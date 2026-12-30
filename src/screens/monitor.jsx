import { useEffect, useRef, useState } from 'react'
import writeExcel from 'write-excel-file/browser'
import { useStore, useTick, useCycles, useCycle, now as serverNow, live, jobOf, opOf, me, queueOf, findCycle, decide, closeNg, openNg, selectModel, readNotifs } from '../store.js'
import { can, readiness, cycleResult, RES, dtk, finalRes, needsDecision, escalation, activeMaster, RIGHTS } from '../logic.js'
import { Page, Card, Icon, Btn, Status, Select, Field, Input, Camera, Bar, Table, jam, jamDtk, tgl, isoDay, handMarks } from '../ui.jsx'
import { go, toast } from '../nav.js'

const jobOpts = (s) => s.jobs.map((j) => [j.id, j.name])

export function Live({ jobId }) {
  const s = useStore()
  useTick(100)
  const box = useRef()
  const id = jobOf(jobId) ? jobId : 'panoramic'
  const job = jobOf(id)
  const model = s.select[id]
  const r = readiness(s, id, model)
  const L = live[id]
  const user = me(s)
  const at = L?.i ?? 0, list = useRef()
  // daftar panjang digulir di dalam kotaknya sendiri, langkah sekarang selalu terlihat
  useEffect(() => { const u = list.current, li = u?.children[Math.min(at, L.names.length - 1)]; if (li) u.scrollTop = li.offsetTop - u.offsetTop - u.clientHeight / 2 + li.offsetHeight }, [at, id])
  const pick = (
    <div className="head">
      <div className="row grow" style={{ alignItems: 'end' }}>
        <div className="pj"><Select label="Pilih job" value={id} onChange={(v) => go('/live/' + v)} options={jobOpts(s)} /></div>
        <div className="pm"><Select label="Model kendaraan" value={model} disabled={!can(user, 'anotasi')} onChange={async (v) => { if (await selectModel(id, v)) toast('Dipakai mulai siklus berikutnya') }} options={s.models} /></div>
      </div>
      {L && <div className="row" style={{ gap: 20 }}>
        <span className="row" style={{ gap: 8 }}><Icon n="user" />{opOf(L.operatorId)?.name || 'Belum ada operator di Henkaten'}</span>
        <span className="row" style={{ gap: 8 }}><Icon n="jam" /><span>{L.model}, siklus ke-{L.no}<span className="mulai">, mulai {jamDtk(L.start)}</span></span></span>
        <span className="live">LIVE</span></div>}
    </div>
  )
  if (!L) return <>{pick}<NotReady s={s} id={id} job={job} model={model} r={r} user={user} /></>
  const now = serverNow()
  const cur = L.done ? null : L.i
  const running = !L.done && !L.pause
  const t = running ? Math.min(L.stepDur ?? 3600, Math.max(0, (now - L.stepStart) / 1000)) : 0
  const end = L.done ? L.steps.at(-1).at : now
  const total = (end - L.start) / 1000
  const work = L.steps.reduce((a, x) => a + x.dur, 0) + t
  const target = L.segs.reduce((a, g) => a + g.target, 0)
  const nextI = L.pause ? L.i + 1 : L.i + 1 < L.segs.length ? L.i + 1 : null
  const alerts = L.steps.map((x, i) => ({ x, i })).filter(({ x }) => needsDecision(x) || (x.decision?.res === 'ng' && !x.closed))
  const al = alerts.at(-1)
  const seg = L.segs[L.i]
  const mark = running ? { left: 'ok', right: 'ok' } : handMarks(L.steps.at(-1))
  return (
    <div className="one">{pick}
      <div className="lv">
        <div className="lv-main">
          <Card className="vid">
            <div ref={box} className="fit">
              <Camera person area={seg.area} next={!L.done && nextI != null ? L.segs[nextI].area : null} {...mark} label={`Kamera live ${job.name}`}>
                <span className="tag small-hide" style={{ left: '55.4%', top: '10%' }}>Operator</span>
                <button className="ib" style={{ position: 'absolute', right: 16, top: 16 }} aria-label="Layar penuh" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current.requestFullscreen?.())}><Icon n="besar" /></button>
                <div className="tags"><span className="tag big"><Icon n="timer" s={26} />{dtk(total)} dtk</span>
                  <span className="tag">{L.done ? 'Siklus selesai' : L.pause ? 'Jeda' : `${L.names[cur]}${L.conf == null ? '' : `, yakin ${L.conf}%`}`}</span></div>
              </Camera>
            </div>
            <div className="now">
              <div><p className="small muted">{L.done ? 'Siklus selesai' : `Sekarang, langkah ${cur + 1} dari ${L.segs.length}`}</p>{L.done ? <Status k={cycleResult(L.steps)}>{RES[cycleResult(L.steps)]}</Status> : <h2>{L.names[cur]}</h2>}</div>
              <div className="stack"><div className="kv"><b>{dtk(running ? t : L.steps.at(-1)?.dur || 0)} dtk</b><span className="muted">target {dtk(seg.target)} dtk</span></div><Bar label="Waktu langkah" v={(running ? t : L.steps.at(-1)?.dur || 0) / seg.target} /></div>
              <div><p className="small muted">Berikutnya</p><h2>{!L.done && nextI != null ? L.names[nextI] : 'Siklus baru'}</h2></div>
            </div>
          </Card>
          <section className="card logs"><ul className="log" tabIndex="0" aria-label="Log aktivitas siklus ini">{L.log.map((g, i) => <li key={i}><span className="small muted">{jamDtk(g.at)}</span><span>{g.text}</span><span className={`pill p-${g.tag}`}>{g.tag === 'run' ? 'Mulai' : RES[g.tag]}</span></li>)}</ul></section>
        </div>
        <div className="lv-side">
          <Card title="Urutan kerja" icon="list" className="seq" right={<span className="small muted">{L.steps.length} dari {L.segs.length} selesai</span>}>
            <ol className="steps" ref={list} tabIndex="0" aria-label="Urutan kerja">{L.names.map((n, i) => {
              const d = L.steps[i], f = d && finalRes(d), on = running && i === cur
              return <li key={i} className={on ? 'on' : d || i === nextI ? '' : 'wait'} aria-current={on ? 'step' : undefined}><span className={`no ${f || ''}`}>{d ? <Icon n={f} s={16} w={3} /> : i + 1}</span>
                <div>{on || i === nextI ? <b>{n}</b> : n}<div className="small muted sub">{d ? `${RES[f]}${d.dur > d.target ? ', lewat target' : ''}` : on ? 'Sedang berjalan' : i === nextI ? 'Berikutnya' : 'Menunggu'}</div></div>
                <span className="small muted num">{d ? `${dtk(d.dur)} / ` : on ? `${dtk(t)} / ` : ''}{dtk(L.segs[i].target)} dtk</span></li>
            })}</ol>
          </Card>
          <Card><div className="pad cyc">
            <div className="kv"><span><span className="big">{dtk(total)}</span> dari target {dtk(target)} dtk</span></div><Bar label="Waktu siklus" v={total / target} />
            <div className="kv small"><span className="muted">Kerja <b>{dtk(work)}</b></span><span className="muted">Jeda <b>{dtk(Math.max(0, total - work))}</b></span><span className="muted">{total > target ? 'Lewat' : 'Sisa'} <b>{dtk(Math.abs(target - total))} dtk</b></span></div></div></Card>
          {al ? <Card className={finalRes(al.x) === 'ng' ? 'bad' : 'warn'} role="alert"><div className="pad cyc">
            <h3 className="row"><span className={`status s-${finalRes(al.x)}`}><Icon n="awas" s={22} /></span>{al.x.name} {finalRes(al.x) === 'ng' ? 'NG' : 'perlu dicek'}</h3><p className="small">{al.x.reason}{!al.x.decision && finalRes(al.x) === 'ng' ? ' GL dipanggil, line tidak berhenti otomatis.' : ''}</p>
            <Btn kind="main" onClick={() => go(al.x.decision ? `/siklus/${L.id}` : `/keputusan/${L.id}/${al.i}`)}>{al.x.decision ? 'Isi penyebab dan tindakan' : can(user, 'putuskan') ? 'Lihat klip dan putuskan' : 'Lihat klip'}</Btn></div></Card>
            : <Card><div className="pad cyc"><Status k="ok">Tidak ada masalah di siklus ini</Status></div></Card>}
        </div>
      </div>
    </div>
  )
}

function NotReady({ s, id, job, model, r, user }) {
  const m = s.masters.find((x) => x.jobId === id && x.model === model && ['draft', 'review'].includes(x.status))
  const st = [r.cam?.ref && r.cam.on, !!m || !!r.master, !!r.master]
  if (r.ready) return <Card><div className="pad"><h2>Menunggu siklus berikutnya</h2></div></Card>
  const act = !st[0] ? ['Buka posisi kamera', '/posisi/' + id, 'atur'] : m?.status === 'review' ? ['Review master', '/review/' + m.id, 'setujui'] : m ? ['Lanjutkan anotasi', '/anotasi/' + m.id, 'anotasi'] : ['Rekam master', `/rekam/${id}/${encodeURIComponent(model)}`, 'anotasi']
  return (
    <Card><div className="pad" style={{ padding: 36 }}><h1>{job.name} belum bisa dipantau</h1><p className="muted">{r.why}. {model} tidak dinilai sampai langkah di bawah selesai.</p>
      <ol className="steps">{['Kamera menyala dan posisinya disimpan', `Rekam dan anotasi 1 siklus ${model}`, 'GL atau SH menyetujui anotasi sebagai master'].map((t, i) => <li key={t}><span className={`no ${st[i] ? 'ok' : ''}`}>{st[i] ? <Icon n="ok" s={18} w={3} /> : i + 1}</span><div><b>{t}</b><div className="small muted">{st[i] ? 'Selesai' : 'Belum'}</div></div></li>)}</ol>
      <div><Btn kind="main" onClick={() => go(act[1])}>{act[0]}</Btn>{!can(user, act[2]) && <p className="small muted" style={{ marginTop: 10 }}>Langkah ini dikerjakan {RIGHTS[act[2]].roles.join(' atau ')}.</p>}</div></div></Card>
  )
}

export function Cameras() {
  const s = useStore()
  useTick(500)
  const [area, setArea] = useState('')
  const list = s.cameras.map((c) => ({ c, job: jobOf(c.jobId) })).filter((x) => !area || x.job.area === area)
  const ng = openNg(s), q = queueOf(s)
  return (
    <Page icon="grid" title="Semua kamera" sub={`${s.cameras.filter((c) => c.on).length} dari ${s.cameras.length} kamera menyala`} right={<Select label="Area" value={area} onChange={setArea} options={[['', 'Semua area'], ...new Set(s.jobs.map((j) => j.area))]} />}>
      <div className="g2">{list.map(({ c, job }) => {
        const L = live[job.id], n = q.filter((x) => x.c.jobId === job.id).length, b = ng.filter((x) => x.c.jobId === job.id).length
        const [k, t] = !c.on ? ['off', 'Kamera mati'] : b ? ['ng', `${b} NG belum ditutup`] : n ? ['cek', `${n} perlu keputusan`] : L ? ['ok', 'Tidak ada masalah'] : ['off', 'Tidak dinilai']
        return <Card key={job.id}>{c.on ? <Camera area={L?.segs[L.i].area} label={`Kamera ${job.name}`} /> : <div className="off"><b>Kamera mati sejak {jam(c.since)}</b><span className="muted">Periksa kabel jaringan dan daya kamera.</span></div>}
          <div className="pad" style={{ gap: 4 }}><div className="kv"><h2>{job.name}</h2><Status k={k}>{t}</Status></div>
            <div className="kv muted"><span>{(L && opOf(L.operatorId)?.name) || 'Belum ada operator'}</span><span>{L ? (L.done ? 'Siklus selesai' : `Langkah ${L.i + 1} dari ${L.segs.length}`) : c.on ? readiness(s, job.id, s.select[job.id]).why : 'Tidak terpantau'}</span></div>
            <button className="link" onClick={() => go(c.on ? '/live/' + job.id : '/posisi/' + job.id)}>{c.on ? 'Lihat live' : 'Periksa kamera'}</button></div></Card>
      })}</div>
    </Page>
  )
}

const segOf = (s, c, i) => activeMaster(s.masters, c.jobId, c.model)?.segs[i]

export function Decisions({ cid, i }) {
  const s = useStore()
  useTick(5000)
  const [job, setJob] = useState('')
  const [note, setNote] = useState('')
  const q = queueOf(s).filter((x) => !job || x.c.jobId === job)
  const cur = q.find((x) => x.c.id === cid && String(x.i) === i)
  // Kunci langkah yang dibuka supaya tidak berganti saat ada antrean baru masuk.
  const first = !cid && q[0] ? `/keputusan/${q[0].c.id}/${q[0].i}` : ''
  useEffect(() => { if (first) location.replace('#' + first) }, [first])
  const user = me(s), ok = can(user, 'putuskan')
  const done = cid && !cur && findCycle(s, cid)
  const act = async (res) => {
    if (!(await decide(cur.c.id, cur.i, res, note.trim()))) return
    setNote('')
    toast(`Langkah ${cur.i + 1} siklus ${cur.c.no} dinilai ${RES[res]}`)
    go(res === 'ng' ? `/siklus/${cur.c.id}` : '/keputusan')
  }
  return (
    <Page icon="putus" title="Keputusan" sub={q.length ? `${q.length} langkah menunggu keputusan` : 'Semua sudah diputuskan'} right={<Select label="Job" value={job} onChange={(v) => { setJob(v); go('/keputusan') }} options={[['', 'Semua job'], ...jobOpts(s)]} />}>
      <div className="qg"><div className="q">{q.map((x) => {
        const e = escalation(x.s.at, serverNow(), s.rules)
        return <a key={x.c.id + x.i} href={`#/keputusan/${x.c.id}/${x.i}`} aria-current={x === cur ? 'true' : undefined}><span className="kv"><b>Langkah {x.i + 1}, siklus {x.c.no}</b><span className="small muted">{jam(x.s.at)}</span></span>
          <span className="muted">{x.s.name}, {jobOf(x.c.jobId).name}</span><br /><span className="row" style={{ gap: 14 }}><Status k={x.s.res}>{x.s.res === 'ng' ? 'AI menilai NG' : 'AI ragu'}</Status>{e > 0 && <span className="pill p-cek">{e === 2 ? 'Naik ke SH' : 'Diingatkan'}</span>}</span></a>
      })}{!q.length && <Card><div className="pad"><Status k="ok">Tidak ada antrean</Status></div></Card>}</div>
        {cur ? <Card><div className="pad"><Clip s={s} c={cur.c} st={cur.s} i={cur.i} />
          <div className="g2"><div className="stack"><h2>{cur.s.name}</h2><p>{cur.s.res === 'ng' ? 'AI menilai NG. ' : 'AI ragu. '}{cur.s.reason}</p><p className="muted">{cur.c.model}, {opOf(cur.c.operatorId)?.name || 'operator belum dikenal'}, {tgl(cur.s.at)} {jam(cur.s.at)}. Waktu {dtk(cur.s.dur)} dtk, target {dtk(cur.s.target)} dtk.</p></div>
            <Input label="Catatan (tidak wajib)" value={note} onChange={setNote} disabled={!ok} placeholder="Tulis alasan keputusan" /></div>
          {ok ? <div className="g2" style={{ gap: 12 }}><Btn kind="ok" icon="ok" onClick={() => act('ok')}>Nilai OK</Btn><Btn kind="ng" icon="ng" onClick={() => act('ng')}>Nilai NG</Btn></div> : <p className="muted">Hanya GL dan SH yang bisa memutuskan. Peran kamu: {user.role}.</p>}</div></Card>
          : <Card><div className="pad">{done ? <><h2>Langkah ini sudah diputuskan</h2><div><Btn onClick={() => go('/siklus/' + cid)}>Lihat siklus {done.no}</Btn></div></> : <p className="muted">{cid ? 'Siklus ini terputus, jadi tidak dinilai.' : 'Langkah yang NG atau perlu dicek akan muncul di sini.'}</p>}</div></Card>}
      </div>
    </Page>
  )
}

function Clip({ s, c, st, i }) {
  const [play, setPlay] = useState(0)
  useTick(play ? 100 : 5000)
  const t = play ? Math.min(st.dur, (Date.now() - play) / 1000) : 0
  return <><Camera className="round" area={segOf(s, c, i)?.area} {...handMarks(st)} label={`Klip ${st.name}`} />
    <div className="row"><Btn onClick={() => setPlay(Date.now())}>Putar klip</Btn><div className="grow"><Bar label="Posisi klip" v={t / st.dur} /></div><span className="muted num">{dtk(t)} / {dtk(st.dur)} dtk</span></div></>
}

export function History() {
  const s = useStore()
  const [f, setF] = useState({ job: 'panoramic', day: isoDay(Date.now()), op: '', res: '' })
  const [page, setPage] = useState(0)
  const up = (k) => (v) => { setF({ ...f, [k]: v }); setPage(0) }
  const from = f.day ? new Date(f.day + 'T00:00').getTime() : 0
  const base = useCycles({ job: f.job, op: f.op, from, to: f.day ? from + 86400000 : 0 })
  const n = { ok: 0, cek: 0, ng: 0 }
  base.forEach((c) => n[cycleResult(c.steps)]++)
  const list = base.filter((c) => !f.res || cycleResult(c.steps) === f.res)
  const avg = base.length ? base.reduce((a, c) => a + c.dur, 0) / base.length : 0
  // target berbeda per model, jadi hanya ditulis kalau semua siklus yang tampil targetnya sama
  const goals = new Set(base.map((c) => dtk(c.steps.reduce((a, x) => a + x.target, 0)))), goal = goals.size === 1 && [...goals][0]
  const note = (c) => c.steps.map((x, i) => (x.res === 'ok' ? '' : `Langkah ${i + 1}, ${needsDecision(x) ? 'menunggu keputusan' : x.decision.res === 'ng' ? (x.closed ? 'NG sudah ditutup' : 'NG belum ditutup') : 'diubah jadi OK oleh GL'}`)).filter(Boolean).join('. ') || '-'
  const pages = Math.max(1, Math.ceil(list.length / 10)), rows = list.slice(page * 10, page * 10 + 10)
  const excel = async () => {
    const H = ['Siklus', 'Tanggal', 'Jam', 'Job', 'Model', 'Operator', 'Waktu (dtk)', 'Hasil', 'Catatan'].map((value) => ({ value, fontWeight: 'bold' }))
    const D = list.map((c) => [c.no, tgl(c.end), jam(c.end), jobOf(c.jobId).name, c.model, opOf(c.operatorId)?.name || '-', +c.dur.toFixed(1), RES[cycleResult(c.steps)], note(c)].map((value) => ({ value, type: typeof value === 'number' ? Number : String })))
    if (window.self !== window.top) return toast('Unduhan diblokir di halaman pratinjau. Jalankan aplikasinya langsung untuk mengunduh Excel.')
    try { await writeExcel([H, ...D], { columns: [8, 14, 8, 26, 14, 20, 12, 14, 46].map((width) => ({ width })) }).toFile('riwayat-qualitycheckai.xlsx'); toast('File Excel diunduh') } catch { toast('File Excel tidak bisa dibuat di browser ini') }
  }
  return (
    <Page icon="jam" title="Riwayat" sub="Semua siklus yang sudah selesai" right={<Btn onClick={excel} disabled={!list.length}>Unduh Excel</Btn>}>
      <div className="fields"><Select label="Job" value={f.job} onChange={up('job')} options={[['', 'Semua job'], ...jobOpts(s)]} /><Input label="Tanggal" type="date" value={f.day} onChange={up('day')} /><Select label="Operator" value={f.op} onChange={up('op')} options={[['', 'Semua operator'], ...s.operators.map((o) => [o.id, o.name])]} /><Select label="Hasil" value={f.res} onChange={up('res')} options={[['', 'Semua hasil'], ...Object.entries(RES)]} /></div>
      <div className="sum">{[[base.length, 'siklus selesai', ''], [n.ok, base.length ? `OK, ${dtk((n.ok / base.length) * 100)}%` : 'OK', 'ok'], [n.cek, 'perlu dicek', 'cek'], [n.ng, 'NG', 'ng'], [`${dtk(avg)} dtk`, goal ? `rata-rata, target ${goal} dtk` : 'rata-rata', '']].map(([a, b, c]) => <Card key={b}><div className="big" style={c ? { color: `var(--${c})` } : null}>{a}</div><div className="muted">{b}</div></Card>)}</div>
      <Table empty="Tidak ada siklus untuk pilihan ini." cols={[{ t: 'Siklus' }, { t: 'Jam' }, { t: 'Model' }, { t: 'Operator' }, { t: 'Waktu (dtk)', num: 1 }, { t: 'Hasil' }, { t: 'Catatan' }, {}]} rows={rows.map((c) => { const r = cycleResult(c.steps); return { key: c.id, cells: [c.no, jam(c.end), c.model, opOf(c.operatorId)?.name || '-', dtk(c.dur), <Status k={r}>{RES[r]}</Status>, note(c), <button className="link" onClick={() => go('/siklus/' + c.id)}>Lihat detail</button>] } })} />
      <div className="row between"><span className="muted">Menampilkan {rows.length} dari {list.length} siklus</span><div className="row"><Btn disabled={!page} onClick={() => setPage(page - 1)}>Sebelumnya</Btn><Btn disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Berikutnya</Btn></div></div>
    </Page>
  )
}

export function CycleDetail({ id }) {
  const s = useStore()
  const c = useCycle(id)
  const [sel, setSel] = useState(null)
  if (c === null) return <p className="muted" role="status">Memuat siklus...</p>
  if (!c) return <Page icon="jam" title="Siklus tidak ditemukan" sub="Siklus terputus tidak dinilai dan tidak disimpan." right={<Btn onClick={() => go('/riwayat')}>Kembali ke riwayat</Btn>} />
  const first = c.steps.findIndex((x) => x.res !== 'ok')
  const i = Math.min(sel ?? Math.max(0, first), c.steps.length - 1), st = c.steps[i], r = cycleResult(c.steps)
  return (
    <Page icon="jam" title={`Siklus ${c.no}`} sub={`${jobOf(c.jobId).name}, ${c.model}, ${opOf(c.operatorId)?.name || 'operator belum dikenal'}, ${tgl(c.end)} ${jam(c.end)}`} right={<><span className="btn"><Status k={r}>{RES[r]}{c.running ? ', masih berjalan' : ''}</Status></span><Btn onClick={() => go('/riwayat')}>Kembali ke riwayat</Btn></>}>
      <div className="gw"><div className="gap"><Clip key={i} s={s} c={c} st={st} i={i} /><StepBox key={c.id + i} s={s} c={c} st={st} i={i} /></div>
        <Card title="Langkah"><Table cols={[{ t: 'Langkah' }, { t: 'Hasil' }, { t: 'Aktual / target', num: 1 }]} rows={[...c.steps.map((x, k) => ({ key: k, cells: [<button className="link" aria-pressed={k === i} style={k === i ? null : { textDecoration: 'none' }} onClick={() => setSel(k)}>{k + 1}. {x.name}</button>, <Status k={finalRes(x)}>{RES[finalRes(x)]}</Status>, <>{dtk(x.dur)} / {dtk(x.target)}{x.dur > x.target && <div className="small muted">lewat target</div>}</>] })), { key: 't', cells: ['Total siklus', <Status k={r}>{RES[r]}</Status>, `${dtk(c.dur)} / ${dtk(c.steps.reduce((a, x) => a + x.target, 0))}`] }]} /></Card></div>
    </Page>
  )
}

function StepBox({ s, c, st, i }) {
  const [cause, setCause] = useState(''), [action, setAction] = useState('')
  const ok = can(me(s), 'putuskan'), f = finalRes(st), title = <h2>Langkah {i + 1}, {st.name}</h2>
  if (st.res === 'ok' && !st.decision) return <Card><div className="pad">{title}<Status k="ok">AI menilai OK</Status></div></Card>
  return (
    <Card className={f === 'ng' ? 'bad' : f === 'cek' ? 'warn' : 'good'}><div className="pad">{title}<p>{st.reason}</p>
      {st.decision ? <p className="muted">Diputuskan {RES[st.decision.res]} oleh {st.decision.by}, {jam(st.decision.at)}.{st.decision.note && ` Catatan: ${st.decision.note}`}</p> : <p className="muted">Belum ada keputusan GL.</p>}
      {!st.decision && ok && <div className="row"><Btn kind="ok" icon="ok" onClick={() => decide(c.id, i, 'ok', '')}>{st.res === 'ng' ? 'Ubah jadi OK' : 'Nilai OK'}</Btn><Btn kind="ng" icon="ng" onClick={() => decide(c.id, i, 'ng', '')}>{st.res === 'ng' ? 'Tetap NG' : 'Nilai NG'}</Btn></div>}
      {st.decision?.res === 'ng' && (st.closed ? <><Status k="ok">NG sudah ditutup oleh {st.closed.by}, {jam(st.closed.at)}</Status><div><p className="small muted">Penyebab</p><p>{st.closed.cause}</p></div><div><p className="small muted">Tindakan</p><p>{st.closed.action}</p></div></>
        : ok ? <form className="gap" onSubmit={async (e) => { e.preventDefault(); if (await closeNg(c.id, i, cause.trim(), action.trim())) toast('NG ditutup') }}><Input label="Penyebab" value={cause} onChange={setCause} required placeholder="Contoh: botol primer habis" /><Input label="Tindakan" value={action} onChange={setAction} required placeholder="Contoh: primer dioles ulang" /><div><button className="btn b-main" disabled={!cause.trim() || !action.trim()}>Tutup NG</button></div></form> : <Status k="ng">NG belum ditutup</Status>)}
    </div></Card>
  )
}

export function Notifs() {
  const s = useStore()
  const [k, setK] = useState('')
  const list = s.notifs.filter((n) => !k || n.kind === k), today = isoDay(Date.now())
  const read = readNotifs
  const sec = (t, l) => l.length > 0 && <><h2>{t}</h2>{l.map((n) => <Card key={n.id}><div className="pad row" style={{ flexDirection: 'row' }}><div className="grow"><Status k={n.kind}>{n.title}</Status><p className="muted">{n.text}</p></div>{!n.read && <span className="pill">Baru</span>}<span className="muted">{jam(n.at)}</span><Btn onClick={() => { read(n.id); go(n.to) }}>Buka</Btn></div></Card>)}</>
  return (
    <Page icon="bel" title="Notifikasi" sub={`${s.notifs.filter((n) => !n.read).length} belum dibaca`} right={<><Select label="Jenis" value={k} onChange={setK} options={[['', 'Semua jenis'], ['ng', 'NG'], ['cek', 'Perlu tindakan'], ['off', 'Kamera mati'], ['ok', 'Informasi']]} /><Btn onClick={() => read()}>Tandai semua dibaca</Btn></>}>
      {sec('Hari ini', list.filter((n) => isoDay(n.at) === today))}{sec('Sebelumnya', list.filter((n) => isoDay(n.at) !== today))}{!list.length && <p className="muted">Belum ada notifikasi.</p>}
    </Page>
  )
}
