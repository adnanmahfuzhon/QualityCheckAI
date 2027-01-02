import { useEffect, useRef, useState } from 'react'
import writeExcel from 'write-excel-file/browser'
import { useStore, useTick, useCycles, useCycle, now as serverNow, live, jobOf, opOf, me, queueOf, findCycle, decide, closeNg, openNg, selectModel, skipUnit, setTakt, readNotifs, stopCycle, useSession }  from '../store.js'
import { can, readiness, cycleResult, RES, dtk, finalRes, needsDecision, escalation, activeMaster, RIGHTS, KINDS, kindOf, ctJudge, taktOf, stepsOf, modelNow, nextUnit, unitText, opens } from '../logic.js'
import { Page, Card, Icon, Btn, Status, Select, Field, Input, Camera, Bar, Table, Pager, Modal, jam, jamDtk, tgl, isoDay, handMarks } from '../ui.jsx'
import { useFeed, handsIn, CamNote, TurnOn, RealClip } from '../feed.jsx'
import { go, toast } from '../nav.js'

const jobOpts = (s) => s.jobs.map((j) => [j.id, j.name])

/** Kapan AI mulai mengecek satu langkah, dalam kalimat. */
export const whenText = (g, labels) => (g.when === 'urut' ? 'langsung sesudah langkah sebelumnya' : g.when === 'objek' ? `saat ${labels.find((l) => l.id === g.obj)?.name || 'objek'} ada di area kerja` : 'saat tangan masuk area kerja')

export function TaktForm({ plant, onClose }) {
  const [v, setV] = useState(String(+(plant.takt / 60).toFixed(3))), sec = Math.round(+v * 600) / 10
  return <Modal title={`Takt time ${plant.name}`} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); if (await setTakt(plant.id, sec)) { toast('Takt time disimpan'); onClose() } }}>
    <Input label="Takt time (menit per mobil)" type="number" min="0.02" max="60" step="any" required value={v} onChange={setV} hint={sec > 0 ? `Sama dengan ${dtk(sec)} detik` : 'Isi angka lebih dari 0'} />
    <p className="muted">Berlaku untuk semua job di {plant.name}. Siklus yang sudah selesai tetap memakai takt time saat itu.</p>
    <div className="row" style={{ justifyContent: 'flex-end' }}><Btn onClick={onClose}>Batal</Btn><button className="btn b-main" disabled={!(sec >= 1)}>Simpan</button></div></form></Modal>
}

export function Live({ jobId }) {
  const s = useStore()
  useTick(100)
  const box = useRef()
  const id = jobOf(jobId) ? jobId : s.jobs[0].id
  const job = jobOf(id)
  const model = modelNow(s, id), next = s.select[id] === 'auto' ? nextUnit(s, id) : null
  const [setT, setSetT] = useState(false)
  const r = readiness(s, id, model)
  const { demo } = useSession(), feed = useFeed(r.cam?.id, !demo)
  // siap, tetapi operator belum mulai: layar yang sama dengan langkah 1 ditunggu
  const L = live[id] || (!demo && r.ready && { waiting: true, model, no: (s.counter[id] || 0) + 1, operatorId: s.operators.find((o) => o.on && o.jobId === id)?.id, takt: taktOf(s, id), unit: next, start: serverNow(), pause: 1, segs: r.master.segs, names: stepsOf(job, model).map((x) => x.name), steps: [], i: 0 })
  const user = me(s)
  const at = L?.i ?? 0, list = useRef()
  // daftar panjang digulir di dalam kotaknya sendiri, langkah sekarang selalu terlihat
  useEffect(() => { const u = list.current, li = u?.children[Math.min(at, L.names.length - 1)]; if (li) u.scrollTop = li.offsetTop - u.offsetTop - u.clientHeight / 2 + li.offsetHeight }, [at, id])
  const pick = (
    <div className="head">
      <div className="row grow" style={{ alignItems: 'end' }}>
        <div className="pj"><Select label="Pilih job" value={id} onChange={(v) => go('/live/' + v)} options={jobOpts(s)} /></div>
        <div className="pm"><Select label="Model kendaraan" value={s.select[id]} disabled={!can(user, 'anotasi')} onChange={async (v) => { if (await selectModel(id, v)) toast('Dipakai mulai siklus berikutnya') }} options={[...(s.manifest.units.length || s.select[id] === 'auto' ? [['auto', s.manifest.units.length ? 'Otomatis (manifest)' : 'Pilih mobil']] : []), ...s.models]} /></div>
      </div>
      {L && <div className="row" style={{ gap: 20 }}>
        <span className="row" style={{ gap: 8 }}><Icon n="user" />{opOf(L.operatorId)?.name || 'Operator belum diisi'}</span>
        <span className="row" style={{ gap: 8 }}><Icon n="jam" /><span>{L.model}, {L.unit ? `unit ${L.unit.seq || L.unit.id}` : `siklus ke-${L.no}`}{!L.waiting && <span className="mulai">, mulai {jamDtk(L.start)}</span>}</span></span>
        <span className={`live ${demo || feed.el ? '' : 'mati'}`}>{demo ? 'CONTOH' : feed.el ? 'LIVE' : 'TANPA GAMBAR'}</span></div>}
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
  const takt = L.takt, over = takt && total > takt, plant = s.plants.find((p) => p.id === job.plantId), stepT = running ? t : L.steps.at(-1)?.dur || 0
  const nextI = L.waiting ? 0 : L.i + 1 < L.segs.length ? L.i + 1 : null
  const alerts = L.steps.map((x, i) => ({ x, i })).filter(({ x }) => needsDecision(x) || (x.decision?.res === 'ng' && !x.closed))
  const al = alerts.at(-1)
  const seg = L.segs[L.i]
  const mark = !demo ? handsIn(feed.pose, L.waiting || L.pause ? L.segs[nextI]?.area : seg.area, s.rules.margin) : running ? { left: 'ok', right: 'ok' } : handMarks(L.steps.at(-1))
  return (
    <div className="one">{pick}
      <div className="lv">
        <div className="lv-main">
          <Card className="vid">
            <div ref={box} className="fit">
              <Camera person src={demo ? undefined : feed.el || undefined} pose={demo ? undefined : feed.pose} area={L.waiting ? null : seg.area} next={!L.done && nextI != null ? L.segs[nextI].area : null} {...mark} label={`Kamera live ${job.name}`}>
                {demo && <span className="tag small-hide" style={{ left: '55.4%', top: '10%' }}>Operator</span>}
                <button className="ib" style={{ position: 'absolute', right: 16, top: 16 }} aria-label="Layar penuh" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current.requestFullscreen?.())}><Icon n="besar" /></button>
                <div className="tags"><span className="tag big"><Icon n="timer" s={26} />{dtk(total)} dtk</span>
                  <span className="tag">{L.waiting ? 'Menunggu langkah 1' : L.done ? 'Siklus selesai' : L.pause ? 'Jeda' : `${L.names[cur]}${L.conf == null ? '' : `, yakin ${L.conf}%`}`}</span></div>
              </Camera>
            </div>
            <div className="now">
              <div><p className="small muted">{L.waiting ? 'Siklus berikutnya' : L.done ? 'Siklus selesai' : `Sekarang, langkah ${cur + 1} dari ${L.segs.length}`}</p>{L.done ? <Status k={cycleResult(L.steps)}>{RES[cycleResult(L.steps)]}</Status> : <h2>{L.waiting ? 'Menunggu operator mulai' : L.names[cur]}</h2>}{feed.mine && <CamNote id={r.cam.id} />}</div>
              <div className="stack"><div className="kv"><b>{dtk(stepT)} dtk</b><span className="muted">target {dtk(seg.target)} dtk</span></div><Bar label="Waktu langkah" v={stepT / seg.target} tone={stepT > seg.target ? 'ng' : 'ok'} /></div>
              <div><p className="small muted">{L.waiting ? 'Mulai dari' : 'Berikutnya'}</p><h2>{!L.done && nextI != null ? L.names[nextI] : 'Siklus baru'}</h2>{!L.done && nextI != null && <p className="small muted when">Dicek {whenText(L.segs[nextI], s.labels)}</p>}</div>
            </div>
          </Card>
        </div>
        <div className="lv-side">
          <Card title="Urutan kerja" icon="list" className="seq" right={<span className="small muted">{L.steps.length} dari {L.segs.length} selesai</span>}>
            <ol className="steps" ref={list} tabIndex="0" aria-label="Urutan kerja">{L.names.map((n, i) => {
              const d = L.steps[i], f = d && finalRes(d), on = running && i === cur
              return <li key={i} className={on ? 'on' : d || i === nextI ? '' : 'wait'} aria-current={on ? 'step' : undefined}><span className={`no ${f || ''}`}>{d ? <Icon n={f} s={16} w={3} /> : i + 1}</span>
                <div>{on || i === nextI ? <b>{n}</b> : n}</div>
                <span className="small muted num">{d ? `${dtk(d.dur)} / ` : on ? `${dtk(t)} / ` : ''}{dtk(L.segs[i].target)} dtk</span></li>
            })}</ol>
          </Card>
          <Card><div className="pad cyc">
            <div className="kv"><span><span className="big">{dtk(total)}</span> {takt ? `dari takt ${dtk(takt)} dtk` : 'dtk'}</span>{plant && can(user, 'anotasi') && <button className="link" onClick={() => setSetT(true)}>Atur takt</button>}</div>{takt && <Bar label="Cycle time dibanding takt time" v={total / takt} tone={over ? 'ng' : 'ok'} />}
            <div className="kv small"><span className="muted">Kerja <b>{dtk(work)}</b></span><span className="muted">Jeda <b>{dtk(Math.max(0, total - work))}</b></span>{takt && <span className="muted">{over ? 'Lewat' : 'Sisa'} <b>{dtk(Math.abs(takt - total))} dtk</b></span>}</div>
            {s.select[id] === 'auto' && <div className="kv small unit"><span className="muted">Unit berikutnya <b>{next ? `${next.seq || next.id}, ${next.model}` : 'belum ada'}</b></span>{next && can(user, 'anotasi') && <button className="link" onClick={() => skipUnit(id, next.id)}>Lewati</button>}</div>}
            {!demo && !L.waiting && !L.done && can(user, 'anotasi') && <div className="kv small unit"><button className="link" onClick={async () => { if (await stopCycle(id, true)) toast('Siklus diselesaikan. Langkah yang belum terlihat dinilai terlewat.') }}>Selesaikan siklus</button><button className="link" onClick={async () => { if (await stopCycle(id, false)) toast('Siklus dibatalkan dan tidak dinilai') }}>Batalkan</button></div>}</div></Card>
          {al ? <Card className={finalRes(al.x) === 'ng' ? 'bad' : 'warn'} role="alert"><div className="pad cyc">
            <h3 className="row"><span className={`status s-${finalRes(al.x)}`}><Icon n="awas" s={22} /></span>{al.x.name} {finalRes(al.x) === 'ng' ? 'NG' : 'perlu dicek'}</h3><p className="small">{al.x.reason}{!al.x.decision && finalRes(al.x) === 'ng' ? ' GL dipanggil, line tidak berhenti otomatis.' : ''}</p>
            <Btn kind="main" onClick={() => go(al.x.decision || !opens(user, 'keputusan') ? `/siklus/${L.id}` : `/keputusan/${L.id}/${al.i}`)}>{al.x.decision && can(user, 'putuskan') ? 'Isi penyebab dan tindakan' : can(user, 'putuskan') ? 'Lihat klip dan putuskan' : 'Lihat klip'}</Btn></div></Card>
            : <Card><div className="pad cyc"><Status k={L.waiting ? 'off' : 'ok'}>{L.waiting ? 'Belum ada siklus berjalan' : 'Tidak ada masalah di siklus ini'}</Status></div></Card>}
        </div>
      </div>
      {setT && <TaktForm plant={plant} onClose={() => setSetT(false)} />}
    </div>
  )
}

function NotReady({ s, id, job, model, r, user }) {
  const m = s.masters.find((x) => x.jobId === id && x.model === model && ['draft', 'review'].includes(x.status))
  const st = [r.cam?.ref && r.cam.on, !!m || !!r.master, !!r.master]
  const { demo } = useSession()
  if (!model && !demo && can(user, 'anotasi')) return <Card><div className="pad" style={{ padding: 36 }}><h1>Mobil apa yang dikerjakan?</h1><p className="muted">Manifest produksi belum tersambung, jadi model dipilih manual. Ganti pilihannya setiap model mobil berganti, sebelum siklus dimulai.</p><div className="row">{s.models.map((m) => <Btn key={m} kind="main" onClick={() => selectModel(id, m)}>{m}</Btn>)}</div></div></Card>
  if (!model) return <Card><div className="pad"><h1>Model kendaraan belum diketahui</h1><p className="muted">Belum ada unit berikutnya di manifest produksi. Tunggu data manifest, atau pilih model kendaraan secara manual di atas.</p></div></Card>
  if (r.ready) return <Card><div className="pad"><h2>Menunggu siklus berikutnya</h2></div></Card>
  const act = !st[0] && !(r.cam?.ref && m) ? ['Buka posisi kamera', '/posisi/' + id, 'atur'] : m?.status === 'review' ? ['Review master', '/review/' + m.id, 'setujui'] : m ? ['Lanjutkan anotasi', '/anotasi/' + m.id, 'anotasi'] : ['Rekam master', `/rekam/${id}/${encodeURIComponent(model)}`, 'anotasi']
  return (
    <Card><div className="pad" style={{ padding: 36 }}><h1>{job.name} belum bisa dipantau</h1><p className="muted">{r.why}. {model} tidak dinilai sampai langkah di bawah selesai.</p>
      <ol className="steps">{['Kamera menyala dan posisinya disimpan', `Rekam dan anotasi 1 siklus ${model}`, 'GL atau SH menyetujui anotasi sebagai master'].map((t, i) => <li key={t}><span className={`no ${st[i] ? 'ok' : ''}`}>{st[i] ? <Icon n="ok" s={18} w={3} /> : i + 1}</span><div><b>{t}</b><div className="small muted">{st[i] ? 'Selesai' : 'Belum'}</div></div></li>)}</ol>
      {!demo && r.cam && <CamNote id={r.cam.id} />}
      <div className="row">{!demo && r.cam?.ref && !r.cam.on && can(user, 'anotasi') ? <TurnOn id={r.cam.id} /> : can(user, act[2]) && <Btn kind="main" onClick={() => go(act[1])}>{act[0]}</Btn>}{!can(user, act[2]) && <p className="small muted" style={{ marginTop: 10 }}>Langkah ini dikerjakan {RIGHTS[act[2]].roles.join(' atau ')}.</p>}</div></div></Card>
  )
}

function Shot({ c, area, label }) { const { demo } = useSession(), f = useFeed(c.id, !demo); return <Camera area={area} label={label} {...(!demo && { src: f.el || undefined, pose: f.pose })} /> }

export function Cameras() {
  const s = useStore()
  useTick(500)
  const [area, setArea] = useState('')
  const list = s.cameras.filter((c) => jobOf(c.jobId)).map((c) => ({ c, job: jobOf(c.jobId) })).filter((x) => !area || s.areas.find((a) => a.id === area)?.jobIds.includes(x.job.id))
  const ng = openNg(s), q = queueOf(s)
  return (
    <Page icon="grid" title="Semua kamera" sub={`${s.cameras.filter((c) => c.on).length} dari ${s.cameras.length} kamera menyala`} right={<Select label="Area" value={area} onChange={setArea} options={[['', 'Semua area'], ...s.areas.map((a) => [a.id, a.name])]} />}>
      <div className="g2">{list.map(({ c, job }) => {
        const L = live[job.id], n = q.filter((x) => x.c.jobId === job.id).length, b = ng.filter((x) => x.c.jobId === job.id).length
        const [k, t] = !c.on ? ['off', 'Kamera mati'] : b ? ['ng', `${b} NG belum ditutup`] : n ? ['cek', `${n} perlu keputusan`] : L ? ['ok', 'Tidak ada masalah'] : ['off', 'Tidak dinilai']
        return <Card key={job.id}>{c.on ? <Shot c={c} area={L?.segs[L.i]?.area} label={`Kamera ${job.name}`} /> : <div className="off"><b>Kamera mati sejak {jam(c.since)}</b><span className="muted">Nyalakan lagi di perangkat kameranya.</span></div>}
          <div className="pad" style={{ gap: 4 }}><div className="kv"><h2>{job.name}</h2><Status k={k}>{t}</Status></div>
            <div className="kv muted"><span>{(L && opOf(L.operatorId)?.name) || 'Belum ada operator'}</span><span>{L ? (L.done ? 'Siklus selesai' : `Langkah ${L.i + 1} dari ${L.segs.length}`) : c.on ? readiness(s, job.id, modelNow(s, job.id)).why : 'Tidak terpantau'}</span></div>
            {(c.on || opens(me(s), 'posisi')) && <button className="link" onClick={() => go(c.on ? '/live/' + job.id : '/posisi/' + c.id)}>{c.on ? 'Lihat live' : 'Periksa kamera'}</button>}</div></Card>
      })}</div>
    </Page>
  )
}

const segOf = (s, c, i) => activeMaster(s.masters, c.jobId, c.model)?.segs[i]

const HOUR = 3600000
const TIMES = [['', 'Semua waktu'], ['jam', '1 jam terakhir'], ['hari', 'Hari ini'], ['minggu', '7 hari terakhir'], ['rentang', 'Pilih rentang']]
export function Decisions({ cid, i }) {
  const s = useStore()
  useTick(5000)
  const [f, setF] = useState({ job: '', kind: '', time: '', from: isoDay(Date.now()), to: isoDay(Date.now()) }), [note, setNote] = useState('')
  const up = (p) => { setF({ ...f, ...p }); go('/keputusan') }
  const now = serverNow(), day = (d, n = 0) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.getTime() }
  const from = { jam: now - HOUR, hari: new Date().setHours(0, 0, 0, 0), minggu: now - 168 * HOUR, rentang: f.from ? day(f.from) : 0 }[f.time] || 0, to = f.time === 'rentang' && f.to ? day(f.to, 1) : Infinity
  const late = (x) => escalation(x.s.at, now, s.rules) === 2, fits = (x, k) => !k || (k === 'sh' ? late(x) : kindOf(x.s) === k)
  const all = queueOf(s).filter((x) => (!f.job || x.c.jobId === f.job) && x.s.at >= from && x.s.at < to), q = all.filter((x) => fits(x, f.kind))
  const cur = q.find((x) => x.c.id === cid && String(x.i) === i)
  // Kunci langkah yang dibuka supaya tidak berganti saat ada antrean baru masuk.
  const first = !cid && q[0] ? `/keputusan/${q[0].c.id}/${q[0].i}` : ''
  useEffect(() => { if (first) location.replace('#' + first) }, [first])
  useEffect(() => setNote(''), [cid, i])
  const user = me(s), ok = can(user, 'putuskan')
  const done = cid && !cur && findCycle(s, cid)
  const act = async (res) => {
    if (!(await decide(cur.c.id, cur.i, res, note.trim()))) return
    toast(`Langkah ${cur.i + 1} siklus ${cur.c.no} dinilai ${RES[res]}`)
    go(res === 'ng' ? `/siklus/${cur.c.id}` : '/keputusan')
  }
  return (
    <Page icon="putus" title="Keputusan" sub={all.length ? `${all.length} langkah menunggu keputusan` : 'Semua sudah diputuskan'} right={<>{f.time === 'rentang' && <><Input label="Dari" type="date" value={f.from} max={f.to} onChange={(v) => up({ from: v })} /><Input label="Sampai" type="date" value={f.to} min={f.from} onChange={(v) => up({ to: v })} /></>}<Select label="Waktu" value={f.time} onChange={(time) => up({ time })} options={TIMES} />{s.jobs.length > 1 && <Select label="Job" value={f.job} onChange={(job) => up({ job })} options={[['', 'Semua job'], ...jobOpts(s)]} />}</>}>
      <div className="fix">
        <div className="kinds" role="group" aria-label="Jenis keputusan">{[['', 'Semua', ''], ['cek', KINDS.cek, 'cek'], ['ng', KINDS.ng, 'ng'], ['skip', KINDS.skip, 'ng'], ['sh', 'Sudah naik ke SH', 'cek']].map(([k, t, c]) => { const n = all.filter((x) => fits(x, k)).length; return <button key={k} type="button" className="kind" aria-pressed={f.kind === k} onClick={() => up({ kind: k })}><span className="kv"><b className="big">{n}</b><span>{t}</span></span><span className="bar"><i style={{ transform: `scaleX(${all.length ? n / all.length : 0})`, background: c ? `var(--${c})` : undefined }} /></span></button> })}</div>
        <div className="qg"><div className="q">{q.map((x) => {
          const e = escalation(x.s.at, now, s.rules)
          return <a key={x.c.id + x.i} href={`#/keputusan/${x.c.id}/${x.i}`} aria-current={x === cur ? 'true' : undefined}><span className="kv"><b>Langkah {x.i + 1}, siklus {x.c.no}</b><span className="small muted">{now - x.s.at > 12 * HOUR ? `${tgl(x.s.at)} ` : ''}{jam(x.s.at)}</span></span>
            <span className="muted">{x.s.name}</span><br /><span className="row" style={{ gap: 14 }}><Status k={x.s.res}>{KINDS[kindOf(x.s)]}</Status>{e > 0 && <span className="pill p-cek">{e === 2 ? 'Naik ke SH' : 'Diingatkan'}</span>}</span></a>
        })}{!q.length && <Card><div className="pad"><Status k="ok">{all.length ? 'Tidak ada untuk pilihan ini' : 'Tidak ada antrean'}</Status></div></Card>}</div>
          {cur ? <Card className="dec"><Clip key={cid + i} s={s} c={cur.c} st={cur.s} i={cur.i} />
            <div className="stack"><h2>{cur.s.name}</h2><p>{KINDS[kindOf(cur.s)]}. {cur.s.reason}</p><p className="small muted">{jobOf(cur.c.jobId).name}, {cur.c.model}{cur.c.unit ? `, unit ${unitText(cur.c.unit)}` : ''}, {opOf(cur.c.operatorId)?.name || 'operator belum dikenal'}, {tgl(cur.s.at)} {jam(cur.s.at)}. Waktu {dtk(cur.s.dur)} dtk, target {dtk(cur.s.target)} dtk.</p></div>
            {ok ? <div className="judge"><input aria-label="Catatan (tidak wajib)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan (tidak wajib)" /><Btn kind="ok" icon="ok" onClick={() => act('ok')}>Nilai OK</Btn><Btn kind="ng" icon="ng" onClick={() => act('ng')}>Nilai NG</Btn></div> : <p className="muted">Hanya GL dan SH yang bisa memutuskan.</p>}</Card>
            : <Card><div className="pad">{done ? <><h2>Langkah ini sudah diputuskan</h2><div><Btn onClick={() => go('/siklus/' + cid)}>Lihat siklus {done.no}</Btn></div></> : <p className="muted">{cid ? 'Siklus ini terputus, jadi tidak dinilai.' : 'Langkah yang NG atau perlu dicek akan muncul di sini.'}</p>}</div></Card>}
        </div></div>
    </Page>
  )
}

function Clip(p) { const { demo } = useSession(); return demo ? <SampleClip {...p} /> : <RealClip {...p} area={segOf(p.s, p.c, p.i)?.area} /> }
function SampleClip({ s, c, st, i }) {
  const [play, setPlay] = useState(0)
  useTick(play ? 100 : 5000)
  const t = play ? Math.min(st.dur, (Date.now() - play) / 1000) : 0
  return <><div className="fit"><Camera className="round" area={segOf(s, c, i)?.area} {...handMarks(st)} label={`Klip ${st.name}`} /></div>
    <div className="row"><Btn onClick={() => setPlay(Date.now())}>Putar klip</Btn><div className="grow"><Bar label="Posisi klip" v={t / st.dur} /></div><span className="muted num">{dtk(t)} / {dtk(st.dur)} dtk</span></div></>
}

const CT = { ok: 'OK', ng: 'NG' }
export function History() {
  const s = useStore()
  const [f, setF] = useState({ job: s.jobs.length === 1 ? s.jobs[0].id : '', day: isoDay(Date.now()), op: '', res: '', ct: '', unit: '' })
  const [page, setPage] = useState(0), [per, setPer] = useState('10')
  const up = (k) => (v) => { setF({ ...f, [k]: v }); setPage(0) }
  const from = f.day ? new Date(f.day + 'T00:00').getTime() : 0, find = f.unit.trim().toLowerCase()
  const taktC = (c) => c.takt ?? taktOf(s, c.jobId), ctOf = (c) => ctJudge(c.dur, taktC(c))
  // mencari unit tidak dibatasi tanggal, karena biasanya harinya justru belum diketahui
  const base = useCycles({ job: f.job, op: f.op, from: find ? 0 : from, to: f.day && !find ? from + 86400000 : 0 }).filter((c) => !find || [String(c.no), c.unit?.seq, c.unit?.suffix, c.unit?.vin].some((x) => x?.toLowerCase().includes(find)))
  const n = { ok: 0, cek: 0, ng: 0 }
  base.forEach((c) => n[cycleResult(c.steps)]++)
  const list = base.filter((c) => (!f.res || cycleResult(c.steps) === f.res) && (!f.ct || ctOf(c) === f.ct))
  const avg = base.length ? base.reduce((a, c) => a + c.dur, 0) / base.length : 0, slow = base.filter((c) => ctOf(c) === 'ng').length
  const note = (c) => c.steps.map((x, i) => (x.res === 'ok' ? '' : `Langkah ${i + 1}, ${needsDecision(x) ? 'menunggu keputusan' : x.decision.res === 'ng' ? (x.closed ? 'NG sudah ditutup' : 'NG belum ditutup') : 'diubah jadi OK oleh GL'}`)).filter(Boolean).join('. ') || '-'
  const pages = Math.max(1, Math.ceil(list.length / per)), at = Math.min(page, pages - 1), rows = list.slice(at * per, at * per + +per)
  const excel = async () => {
    const H = ['Siklus', 'Tanggal', 'Jam', 'Job', 'Model', 'Sequence', 'Suffix', 'VIN', 'Operator', 'Cycle Time (dtk)', 'Takt Time (dtk)', 'CT Judgement', 'Hasil', 'Catatan'].map((value) => ({ value, fontWeight: 'bold' }))
    const D = list.map((c) => [c.no, tgl(c.end), jam(c.end), jobOf(c.jobId).name, c.model, c.unit?.seq || '-', c.unit?.suffix || '-', c.unit?.vin || '-', opOf(c.operatorId)?.name || '-', +c.dur.toFixed(1), taktC(c) ?? '-', CT[ctOf(c)] || '-', RES[cycleResult(c.steps)], note(c)].map((value) => ({ value, type: typeof value === 'number' ? Number : String })))
    if (window.self !== window.top) return toast('Unduhan diblokir di halaman pratinjau. Jalankan aplikasinya langsung untuk mengunduh Excel.')
    try { await writeExcel([H, ...D], { columns: [8, 14, 8, 22, 14, 11, 9, 20, 20, 16, 15, 14, 14, 46].map((width) => ({ width })) }).toFile('riwayat-qualitycheckai.xlsx'); toast('File Excel diunduh') } catch { toast('File Excel tidak bisa dibuat di browser ini') }
  }
  return (
    <Page icon="jam" title="Riwayat" sub="Semua siklus yang sudah selesai" right={<Btn onClick={excel} disabled={!list.length}>Unduh Excel</Btn>}>
      <div className="fields six"><Input label="Cari unit" type="search" value={f.unit} onChange={up('unit')} placeholder="Sequence, suffix, VIN" />{s.jobs.length > 1 && <Select label="Job" value={f.job} onChange={up('job')} options={[['', 'Semua job'], ...jobOpts(s)]} />}<Input label="Tanggal" type="date" value={f.day} disabled={!!find} onChange={up('day')} /><Select label="Operator" value={f.op} onChange={up('op')} options={[['', 'Semua operator'], ...s.operators.map((o) => [o.id, o.name])]} /><Select label="Hasil" value={f.res} onChange={up('res')} options={[['', 'Semua hasil'], ...Object.entries(RES)]} /><Select label="CT Judgement" value={f.ct} onChange={up('ct')} options={[['', 'Semua'], ...Object.entries(CT)]} /></div>
      <div className="sum">{[[base.length, find ? 'siklus, semua tanggal' : 'siklus selesai', ''], [n.ok, base.length ? `OK, ${dtk((n.ok / base.length) * 100)}%` : 'OK', 'ok'], [n.cek, 'perlu dicek', 'cek'], [n.ng, 'NG', 'ng'], [`${dtk(avg)} dtk`, `rata-rata cycle time, ${slow} lewat takt`, '']].map(([a, b, c]) => <Card key={b}><div className="big" style={c ? { color: `var(--${c})` } : null}>{a}</div><div className="muted">{b}</div></Card>)}</div>
      <Table empty="Tidak ada siklus untuk pilihan ini." cols={[{ t: 'Siklus' }, { t: 'Unit' }, { t: 'Jam' }, { t: 'Model' }, { t: 'Operator' }, { t: 'Cycle Time', num: 1 }, { t: 'Takt Time', num: 1 }, { t: 'CT Judgement' }, { t: 'Hasil' }, { t: 'Catatan' }, {}]} rows={rows.map((c) => { const r = cycleResult(c.steps), ct = ctOf(c); return { key: c.id, cells: [c.no, c.unit ? <>{c.unit.seq || c.unit.id}<div className="small muted">{c.unit.suffix}</div></> : '-', <>{jam(c.end)}{find && <div className="small muted">{tgl(c.end)}</div>}</>, c.model, opOf(c.operatorId)?.name || '-', dtk(c.dur), taktC(c) ? dtk(taktC(c)) : '-', ct ? <Status k={ct}>{CT[ct]}</Status> : '-', <Status k={r}>{RES[r]}</Status>, note(c), <button className="link" onClick={() => go('/siklus/' + c.id)}>Lihat detail</button>] } })} />
      <div className="row between"><div className="row"><span className="muted">{list.length ? `${at * per + 1} sampai ${at * per + rows.length} dari ${list.length} siklus` : '0 siklus'}</span><label className="row per"><span className="muted">Baris per halaman</span><select value={per} onChange={(e) => { setPer(e.target.value); setPage(0) }}>{['10', '25', '50', '100'].map((x) => <option key={x}>{x}</option>)}</select></label></div><Pager page={at} pages={pages} onPage={setPage} /></div>
      <p className="small muted">Waktu dalam detik. CT Judgement hanya menilai waktu dan tidak mengubah hasil kualitas.</p>
    </Page>
  )
}

export function CycleDetail({ id }) {
  const s = useStore()
  const c = useCycle(id)
  const [sel, setSel] = useState(null)
  if (c === null) return <p className="muted" role="status">Memuat siklus...</p>
  if (!c) return <Page icon="jam" title="Siklus tidak ditemukan" sub="Siklus terputus tidak dinilai dan tidak disimpan." right={<Btn onClick={() => go('/riwayat')}>Kembali ke riwayat</Btn>} />
  // langkah yang masih perlu dikerjakan dibuka lebih dulu, lalu pindah sendiri sesudah diputuskan
  const pick = [(x) => x.decision?.res === 'ng' && !x.closed, needsDecision, (x) => x.res !== 'ok'].map((g) => c.steps.findIndex(g)).find((k) => k >= 0) ?? 0
  const i = Math.min(sel ?? pick, c.steps.length - 1), st = c.steps[i], r = cycleResult(c.steps), wait = c.steps.filter((x) => needsDecision(x)).length, takt = c.takt ?? taktOf(s, c.jobId), ct = ctJudge(c.dur, takt)
  return (
    <Page icon="jam" title={`Siklus ${c.no}`} sub={[jobOf(c.jobId).name, c.model, c.unit && `unit ${unitText(c.unit)}`, opOf(c.operatorId)?.name || 'operator belum dikenal', `${tgl(c.end)} ${jam(c.end)}`].filter(Boolean).join(', ')} right={<><Status k={r}>{RES[r]}{c.running ? ', masih berjalan' : ''}</Status><Btn onClick={() => go('/riwayat')}>Kembali ke riwayat</Btn></>}>
      <div className="fix"><div className="cd"><div className="cd-l"><Clip key={i} s={s} c={c} st={st} i={i} /><StepBox key={c.id + i} s={s} c={c} st={st} i={i} onDone={() => setSel(null)} /></div>
        <Card title="Langkah" right={wait > 0 && <span className="small muted">{wait} perlu keputusan</span>}><StepList c={c} i={i} onPick={setSel} />
          <div className="pad tot"><div className="kv"><span>Cycle time <b>{dtk(c.dur)} dtk</b></span>{takt && <span className="muted">Takt {dtk(takt)} dtk</span>}{ct && <Status k={ct}>CT {CT[ct]}</Status>}</div></div></Card></div></div>
    </Page>
  )
}
function StepList({ c, i, onPick }) {
  const ref = useRef()
  useEffect(() => { ref.current?.children[i]?.scrollIntoView({ block: 'nearest' }) }, [i])
  return <ol className="steps" ref={ref} tabIndex="0" aria-label="Langkah siklus ini">{c.steps.map((x, k) => { const f = finalRes(x); return <li key={k} className={k === i ? 'on' : ''}><span className={`no ${f}`}><Icon n={f} s={16} w={3} /></span><div><button type="button" className="link" aria-pressed={k === i} onClick={() => onPick(k)}>{k + 1}. {x.name}</button>{(needsDecision(x) || (x.decision?.res === 'ng' && !x.closed)) && <div className="small" style={{ color: `var(--${f})` }}>{needsDecision(x) ? 'Perlu keputusan' : 'NG belum ditutup'}</div>}</div><span className="small muted num">{dtk(x.dur)} / {dtk(x.target)}</span></li> })}</ol>
}

function StepBox({ s, c, st, i, onDone }) {
  const [cause, setCause] = useState(''), [action, setAction] = useState('')
  const ok = can(me(s), 'putuskan'), f = finalRes(st), title = <h2>Langkah {i + 1}, {st.name}</h2>
  if (st.res === 'ok' && !st.decision) return <Card><div className="pad">{title}<Status k="ok">AI menilai OK</Status></div></Card>
  return (
    <Card className={f === 'ng' ? 'bad' : f === 'cek' ? 'warn' : 'good'}><div className="pad">{title}<p>{st.reason}</p>
      {st.decision ? <p className="muted">Diputuskan {RES[st.decision.res]} oleh {st.decision.by}, {jam(st.decision.at)}.{st.decision.note && ` Catatan: ${st.decision.note}`}</p> : <p className="muted">Belum ada keputusan GL.</p>}
      {!st.decision && ok && <div className="row"><Btn kind="ok" icon="ok" onClick={async () => { if (await decide(c.id, i, 'ok', '')) onDone() }}>{st.res === 'ng' ? 'Ubah jadi OK' : 'Nilai OK'}</Btn><Btn kind="ng" icon="ng" onClick={() => decide(c.id, i, 'ng', '')}>{st.res === 'ng' ? 'Tetap NG' : 'Nilai NG'}</Btn></div>}
      {st.decision?.res === 'ng' && (st.closed ? <><Status k="ok">NG sudah ditutup oleh {st.closed.by}, {jam(st.closed.at)}</Status><div><p className="small muted">Penyebab</p><p>{st.closed.cause}</p></div><div><p className="small muted">Tindakan</p><p>{st.closed.action}</p></div></>
        : ok ? <form className="gap" onSubmit={async (e) => { e.preventDefault(); if (await closeNg(c.id, i, cause.trim(), action.trim())) { toast('NG ditutup'); onDone() } }}><div className="g2" style={{ gap: 12 }}><Input label="Penyebab" value={cause} onChange={setCause} required placeholder="Contoh: botol primer habis" /><Input label="Tindakan" value={action} onChange={setAction} required placeholder="Contoh: primer dioles ulang" /></div><div><button className="btn b-main" disabled={!cause.trim() || !action.trim()}>Tutup NG</button></div></form> : <Status k="ng">NG belum ditutup</Status>)}
    </div></Card>
  )
}

export function Notifs() {
  const s = useStore()
  const [k, setK] = useState('')
  const list = s.notifs.filter((n) => !k || n.kind === k), today = isoDay(Date.now())
  const read = readNotifs
  const sec = (t, l) => l.length > 0 && <><h2>{t}</h2>{l.map((n) => <Card key={n.id}><div className="pad row" style={{ flexDirection: 'row' }}><div className="grow"><Status k={n.kind}>{n.title}</Status><p className="muted">{n.text}</p></div>{!n.read && <span className="pill">Baru</span>}<span className="muted">{jam(n.at)}</span>{opens(me(s), n.to.split('/')[1].replace(/^(review|anotasi)$/, 'master').replace('siklus', 'riwayat')) ? <Btn onClick={() => { read(n.id); go(n.to) }}>Buka</Btn> : !n.read && <Btn onClick={() => read(n.id)}>Tandai dibaca</Btn>}</div></Card>)}</>
  return (
    <Page icon="bel" title="Notifikasi" sub={`${s.notifs.filter((n) => !n.read).length} belum dibaca`} right={<><Select label="Jenis" value={k} onChange={setK} options={[['', 'Semua jenis'], ['ng', 'NG'], ['cek', 'Perlu tindakan'], ['off', 'Kamera mati'], ['ok', 'Informasi']]} /><Btn onClick={() => read()}>Tandai semua dibaca</Btn></>}>
      {sec('Hari ini', list.filter((n) => isoDay(n.at) === today))}{sec('Sebelumnya', list.filter((n) => isoDay(n.at) !== today))}{!list.length && <p className="muted">Belum ada notifikasi.</p>}
    </Page>
  )
}
