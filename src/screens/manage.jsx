import { useEffect, useRef, useState } from 'react'
import { useStore, useTick, useCycles, useCompare, useSession, LOCAL, jobOf, me, newMaster, saveSeg, sendMaster, approve, giveBack, setCamera, saveSteps, demoSwap, saveUser, saveRules, setTrial, putVideo, resetData } from '../store.js'
import { can, readiness, annotationIssues, activeMaster, HANDS, stepsOf, masterSteps, RIGHTS, ROLES, dtk } from '../logic.js'
import { Page, Card, Icon, Btn, Status, Select, Input, Field, Camera, Table, Modal, jam, tgl } from '../ui.jsx'
import { go, toast } from '../nav.js'
import { parseSequence, guessModel } from '../sequence.js'
import { usePlayer } from '../player.jsx'
import { Training } from './label.jsx'

const jobOpts = (s) => s.jobs.map((j) => [j.id, j.name])
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
const MS = { approved: ['ok', 'Disetujui'], review: ['cek', 'Menunggu GL'], draft: ['off', 'Draf'], archived: ['off', 'Riwayat'] }

export function Masters() {
  const s = useStore()
  const [f, setF] = useState({ q: '', model: '', ready: '' })
  const [imp, setImp] = useState(false)
  const user = me(s)
  const rows = []
  for (const j of s.jobs) {
    const ms = s.masters.filter((m) => m.jobId === j.id && m.status !== 'archived')
    for (const model of s.models) {
      const all = ms.filter((m) => m.model === model)
      for (const m of all.length ? all : [null]) rows.push({ j, model, m, r: readiness(s, j.id, model), key: j.id + model + (m?.id || '') })
    }
  }
  const list = rows.filter((x) => x.j.name.toLowerCase().includes(f.q.toLowerCase()) && (!f.model || x.model === f.model) && (!f.ready || (x.r.ready && x.m?.status === 'approved' ? 'siap' : 'belum') === f.ready))
  return (
    <Page icon="list" title="Anotasi dan master" sub="Satu master aktif untuk setiap job dan model kendaraan" right={can(user, 'anotasi') && <><Btn onClick={() => setImp(true)}>Impor urutan kerja</Btn><Btn kind="main" onClick={() => go('/rekam')}>Rekam master baru</Btn></>}>
      <div className="fields"><Input label="Cari job" value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Ketik nama job" /><Select label="Model kendaraan" value={f.model} onChange={(model) => setF({ ...f, model })} options={[['', 'Semua model'], ...s.models]} /><Select label="Kesiapan AI" value={f.ready} onChange={(ready) => setF({ ...f, ready })} options={[['', 'Semua status'], ['siap', 'Siap'], ['belum', 'Belum']]} /></div>
      <Table cols={[{ t: 'Job' }, { t: 'Model' }, { t: 'Langkah', num: 1 }, { t: 'Posisi kamera' }, { t: 'Master' }, { t: 'Siap dipantau' }, {}]} rows={list.map(({ j, model, m, r, key }) => {
        const c = r.cam, ready = r.ready && m?.status === 'approved'
        const [t, to] = !c?.ref ? ['Atur kamera', '/posisi/' + j.id] : !c.on ? ['Periksa kamera', '/posisi/' + j.id] : !m ? ['Rekam', `/rekam/${j.id}/${model}`] : m.status === 'draft' ? ['Lanjutkan', '/anotasi/' + m.id] : [m.status === 'review' ? 'Review' : 'Buka master', '/review/' + m.id]
        const [k, l] = m ? MS[m.status] : ['off', 'Belum ada']
        return { key, cells: [j.name, model, stepsOf(j, model).length, <Status k={!c?.ref ? 'off' : c.on ? 'ok' : 'ng'}>{!c?.ref ? 'Belum ada' : c.on ? 'Aktif' : 'Kamera mati'}</Status>, <Status k={k}>{m?.status === 'draft' && m.note ? 'Dikembalikan' : l}</Status>, <Status k={ready ? 'ok' : 'off'}>{ready ? 'Siap' : 'Belum'}</Status>, <span className="row" style={{ flexWrap: 'nowrap' }}><button className="link" onClick={() => go(to)}>{t}</button>{m && <button className="link" style={{ whiteSpace: 'nowrap' }} onClick={() => go('/kotak/' + m.id)}>Kotak objek</button>}</span>] }
      })} />
      <p className="muted">Job siap dipantau kalau kameranya aktif dan anotasinya sudah disetujui GL atau SH.</p>
      {imp && <ImportSteps s={s} onClose={() => setImp(false)} />}
    </Page>
  )
}

/** Urutan kerja dari file CSV standar kerja, satu file untuk satu model kendaraan. */
function ImportSteps({ s, onClose }) {
  const [id, setId] = useState(s.jobs[0].id), [model, setModel] = useState(s.models[0]), [d, setD] = useState(null), [err, setErr] = useState(''), [name, setName] = useState('')
  const { demo } = useSession()
  const pick = async (e) => {
    const f = e.target.files[0]
    setErr(''); setD(null)
    if (!f) return
    try {
      if (f.size > 2e6) throw new Error('File terlalu besar. Maksimal 2 MB.')
      const r = parseSequence(await f.arrayBuffer())
      setD(r); setName(r.process || jobOf(id).name); setModel(guessModel(f.name, s.models) || model)
    } catch (x) { setErr(x.message) }
  }
  const total = d?.steps.reduce((a, x) => a + x.target, 0), has = s.masters.some((m) => m.jobId === id && m.model === model && m.status !== 'archived')
  const save = async (e) => { e.preventDefault(); if (d && await saveSteps(id, model, d.steps, { name, replace: true })) { toast(`${d.steps.length} langkah ${model} disimpan`); onClose() } }
  return <Modal wide title="Impor urutan kerja" onClose={onClose}><form onSubmit={save}>
    <Field label="File CSV urutan kerja" hint="Harus ada kolom Nama Elemen Kerja dan Kerja (detik). Satu file untuk satu model."><input type="file" accept=".csv,.tsv,.txt" onChange={pick} /></Field>
    {err && <p className="err" role="alert">{err}</p>}
    {d && <><div className="fields">{s.jobs.length > 1 && <Select label="Job" value={id} onChange={setId} options={jobOpts(s)} />}<Input label="Nama job" value={name} onChange={setName} required maxLength={80} /><Select label="Model kendaraan" value={model} onChange={setModel} options={s.models} /></div>
      <p><b>{d.steps.length} langkah</b>, total waktu kerja {dtk(total)} dtk{d.takt ? `, takt time ${dtk(d.takt)} dtk` : ''}.{d.takt && total > d.takt ? ' Total waktu kerja lebih lama dari takt time.' : ''}</p>
      <div className="prev"><Table cols={[{ t: 'No', num: 1 }, { t: 'Langkah' }, { t: 'Varian' }, { t: 'Target (dtk)', num: 1 }]} rows={d.steps.map((x, i) => ({ key: i, cells: [i + 1, x.name, x.variant || 'Semua', dtk(x.target)] }))} /></div>
      {has && <p className="muted">{demo ? `Master ${model} yang sekarang diganti master contoh dengan urutan ini, supaya bisa langsung dilihat di Live.` : `Master ${model} yang sekarang masuk riwayat. ${model} tidak dinilai sampai master baru direkam dan disetujui.`}</p>}</>}
    <p className="muted">{LOCAL ? 'Isi file hanya disimpan di browser ini, tidak dikirim ke mana pun.' : 'Isi file disimpan di server QualityCheckAI.'}</p>
    <div className="row" style={{ justifyContent: 'flex-end' }}><Btn onClick={onClose}>Batal</Btn><button className="btn b-main" disabled={!d}>Simpan urutan kerja</button></div></form></Modal>
}

export function Record({ jobId, model: m0 }) {
  const s = useStore()
  const [id, setId] = useState(jobOf(jobId) ? jobId : 'panoramic')
  const [model, setModel] = useState(s.models.includes(m0) ? m0 : s.models[0])
  const [src, setSrc] = useState('contoh')
  const [stream, setStream] = useState(null)
  const [rec, setRec] = useState(null)
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState('')
  const vid = useRef()
  useTick(rec ? 100 : 5000)
  const job = jobOf(id), steps = stepsOf(job, model), cam = s.cameras.find((c) => c.jobId === id), ready = cam?.ref && cam.on
  const okRole = can(me(s), 'anotasi')
  useEffect(() => { if (vid.current) vid.current.srcObject = stream; return () => stream?.getTracks().forEach((t) => t.stop()) }, [stream])
  const pickSrc = async (v) => {
    setErr('')
    if (v === 'contoh') { setSrc(v); setStream(null); return }
    try { setStream(await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })); setSrc(v) } catch { setErr(window.self !== window.top ? 'Kamera diblokir di halaman pratinjau. Jalankan aplikasinya langsung untuk merekam.' : 'Kamera tidak bisa dibuka. Izinkan akses kamera di browser, lalu coba lagi.') }
  }
  const start = () => {
    const r = { at: Date.now(), chunks: [] }
    if (stream && window.MediaRecorder) { r.mr = new MediaRecorder(stream); r.mr.ondataavailable = (e) => r.chunks.push(e.data); r.mr.start(500) }
    setRec(r)
  }
  const stop = async () => {
    const dur = +((Date.now() - rec.at) / 1000).toFixed(1)
    if (dur < steps.length * 0.5) { setErr('Rekaman terlalu pendek untuk 1 siklus. Lanjutkan merekam sampai semua langkah selesai.'); return }
    let blob
    if (rec.mr) blob = await new Promise((ok) => { rec.mr.onstop = () => ok(new Blob(rec.chunks, { type: rec.mr.mimeType })); rec.mr.stop() })
    setRec(null)
    const mid = await newMaster(id, model, dur)
    if (!mid) return
    if (blob) await putVideo(mid, blob)
    go('/anotasi/' + mid)
  }
  const locked = s.masters.some((m) => m.jobId === id && m.model === model && m.status !== 'archived')
  return (
    <Page icon="list" title="Rekam master baru" sub="Pilih job dan model kendaraan, lalu rekam 1 siklus dari kamera">
      <div className="fields"><Select label="Job" value={id} onChange={setId} options={jobOpts(s)} disabled={!!rec} /><Select label="Model kendaraan" value={model} onChange={setModel} options={s.models} disabled={!!rec} /><Select label="Sumber gambar" value={src} onChange={pickSrc} disabled={!!rec} options={[['contoh', 'Gambar contoh'], ['kamera', 'Kamera perangkat ini']]} /></div>
      <div className="gw"><div className="gap">
        <Camera className="round" skeleton={!stream} src={stream && <video ref={vid} autoPlay muted playsInline />} label="Gambar kamera untuk direkam">{rec && <div className="tags"><span className="tag big"><span className="dot" style={{ background: 'var(--ng)' }} />{dtk((Date.now() - rec.at) / 1000)} dtk</span></div>}</Camera>
        <Card className={ready ? 'good' : 'warn'}><div className="pad"><Status k={ready ? 'ok' : 'cek'}>{ready ? 'Posisi kamera sudah disimpan' : cam?.ref ? 'Kamera mati' : 'Posisi kamera belum ada'}</Status>
          <p className="muted">Rekam dari awal sampai akhir 1 siklus yang benar. Rekaman ini jadi acuan AI untuk {job.name}, {model}.</p>{activeMaster(s.masters, id, model) && <p>Job dan model ini sudah punya master. Master lama tetap dipakai sampai yang baru disetujui.</p>}{err && <p className="err" role="alert">{err}</p>}
          <div className="row">{!ready ? <Btn kind="main" onClick={() => go('/posisi/' + id)}>Buka posisi kamera</Btn> : rec ? <Btn kind="ng" onClick={stop}>Selesai rekam</Btn> : <Btn kind="main" onClick={start} disabled={!okRole || !steps.length}>Mulai rekam</Btn>}{!okRole && <span className="muted">Peran kamu tidak bisa merekam.</span>}</div></div></Card></div>
        <Card title="Langkah kerja" icon="list" right={<span className="small muted">{steps.length} langkah</span>}><ol className="steps">{steps.map((x, i) => <li key={i}><span className="no">{i + 1}</span><div><b>{x.name}</b><div className="small muted">{HANDS[x.hand]}{x.variant ? `, ${x.variant}` : ""}</div></div><span className="small muted">target {dtk(x.target)}</span></li>)}</ol>
          <div className="pad"><div><Btn onClick={() => setEdit(true)} disabled={locked || !okRole || !!rec}>Ubah langkah</Btn></div>{locked && <p className="small muted">Langkah dikunci karena sudah dipakai rekaman master.</p>}</div></Card></div>
      {edit && <StepsEditor job={job} model={model} onClose={() => setEdit(false)} />}
    </Page>
  )
}

function StepsEditor({ job, model, onClose }) {
  const [l, setL] = useState(stepsOf(job, model).map((x) => ({ ...x, key: uid() })))
  const up = (i, p) => setL(l.map((x, k) => (k === i ? { ...x, ...p } : x)))
  return <Modal wide title={`Langkah ${job.name}, ${model}`} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); if (await saveSteps(job.id, model, l.map(({ key, ...x }) => ({ ...x, target: +x.target })))) { toast('Langkah disimpan'); onClose() } }}>
    {l.map((x, i) => <div key={x.key} className="row" style={{ alignItems: 'end', flexWrap: 'nowrap' }}><div className="grow"><Input label={`Langkah ${i + 1}`} value={x.name} required onChange={(name) => up(i, { name })} /></div><div style={{ width: 100 }}><Input label="Target (dtk)" type="number" min="0.1" step="0.1" required value={x.target} onChange={(target) => up(i, { target })} /></div><button type="button" className="ib" aria-label={`Hapus langkah ${i + 1}`} disabled={l.length < 2} onClick={() => setL(l.filter((_, k) => k !== i))}><Icon n="tutup" /></button></div>)}
    <div className="row between"><Btn onClick={() => setL([...l, { name: '', target: 5, hand: 'both', key: uid() }])}>Tambah langkah</Btn><button className="btn b-main">Simpan</button></div></form></Modal>
}

const SegBar = ({ segs, dur, t, cur, onPick }) => <div className="seg">{segs.map((g, i) => g.s != null && g.e != null && <button key={i} type="button" className={i === cur ? 'cur' : g.area ? 'done' : ''} style={{ left: `${(g.s / dur) * 100}%`, width: `${Math.max(0, (g.e - g.s) / dur) * 100}%` }} aria-label={`Langkah ${i + 1}`} onClick={() => onPick(i)}>{(g.e - g.s) / dur > 0.028 ? i + 1 : ''}</button>)}<i style={{ left: `${(t / dur) * 100}%` }} /></div>

export function Annotate({ id }) {
  const s = useStore()
  const m = s.masters.find((x) => x.id === id)
  if (!m || m.status !== 'draft') return <Page icon="list" title="Draf tidak ditemukan" sub="Anotasi ini sudah dikirim atau tidak ada." right={<Btn onClick={() => go('/master')}>Kembali ke Anotasi dan master</Btn>} />
  return <AnnotateForm key={id} s={s} m={m} />
}
function AnnotateForm({ s, m }) {
  const job = jobOf(m.jobId), steps = masterSteps(job, m), ok = can(me(s), 'anotasi')
  const [i, setI] = useState(() => Math.max(0, m.segs.findIndex((g) => g.e == null)))
  const [skel, setSkel] = useState(true), [drag, setDrag] = useState(null)
  const p = usePlayer(m.id, m.dur)
  const g = m.segs[i], done = m.segs.filter((x) => x.e != null && x.area).length, issues = annotationIssues(m.segs, steps)
  const up = (patch, k = i) => saveSeg(m.id, k, patch)
  const pt = (e) => { const b = e.currentTarget.getBoundingClientRect(); const c = (v) => Math.max(0, Math.min(1, v)); return { x: c((e.clientX - b.left) / b.width), y: c((e.clientY - b.top) / b.height) } }
  const rect = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  const pick = (k) => { setI(k); if (m.segs[k].s != null) p.seek(m.segs[k].s) }
  const start = () => { const t = +p.t.toFixed(1); up({ s: t, e: g.e != null && g.e > t ? g.e : null }) }
  const finish = () => { const t = +p.t.toFixed(1); const from = g.s ?? (i ? m.segs[i - 1].e : 0) ?? 0; if (t <= from) return toast('Geser video ke waktu setelah langkah dimulai'); up({ s: from, e: t }); if (g.area && i < m.segs.length - 1) setI(i + 1) }
  const prev = i > 0 && m.segs[i - 1].area
  return (
    <Page icon="list" title={`Anotasi ${job.name}`} sub={`${m.model}, 1 siklus, ${done} dari ${steps.length} langkah selesai`} right={<><Btn onClick={() => go('/kotak/' + m.id)}>Kotak objek</Btn><Btn onClick={() => { toast('Draf disimpan'); go('/master') }}>Simpan draf</Btn><Btn kind="main" disabled={!!issues.length || !ok} onClick={async () => { if (await sendMaster(m.id)) { toast('Dikirim ke GL'); go('/master') } }}>Kirim ke GL</Btn></>}>
      {m.note && <Card className="warn"><div className="pad"><Status k="cek">Dikembalikan GL</Status><p>{m.note}</p></div></Card>}
      <div className="gw"><div className="gap">
        <Camera className="round draw" src={p.video} skeleton={skel && !p.url} area={drag ? rect(drag.a, drag.b) : g.area} label="Video anotasi, geser untuk menggambar area kerja"
          onPointerDown={(e) => { if (!ok) return; e.currentTarget.setPointerCapture(e.pointerId); const a = pt(e); setDrag({ a, b: a }) }} onPointerMove={(e) => drag && setDrag({ ...drag, b: pt(e) })}
          onPointerUp={() => { if (!drag) return; const r = rect(drag.a, drag.b); setDrag(null); if (r.w > 0.03 && r.h > 0.03) up({ area: r }) }} onPointerCancel={() => setDrag(null)}>
          <span className="tag" style={{ left: 16, top: 16, pointerEvents: 'none' }}>{g.area ? `Area kerja langkah ${i + 1}` : `Geser di gambar untuk menandai area langkah ${i + 1}`}</span></Camera>
        <SegBar segs={m.segs} dur={m.dur} t={p.t} cur={i} onPick={pick} />
        <input type="range" min="0" max={m.dur} step="0.1" value={p.t} onChange={(e) => p.seek(e.target.value)} aria-label="Posisi video" aria-valuetext={`${dtk(p.t)} detik`} />
        <div className="row"><Btn onClick={p.toggle}>{p.play ? 'Jeda' : 'Putar'}</Btn><Btn onClick={start} disabled={!ok}>Mulai di sini</Btn><Btn kind="main" onClick={finish} disabled={!ok}>Selesai di sini</Btn><span className="muted num">{dtk(p.t)} / {dtk(m.dur)} dtk</span></div>
        <div className="row"><Btn disabled={!prev || !ok} onClick={() => up({ area: m.segs[i - 1].area })}>Pakai area langkah sebelumnya</Btn>{!p.url && <Btn aria-pressed={skel} onClick={() => setSkel(!skel)}>{skel ? 'Sembunyikan' : 'Tampilkan'} titik tubuh</Btn>}</div></div>
        <div className="stack picks">{steps.map((x, k) => { const q = m.segs[k], d = q.e != null && q.area; return <button key={k} type="button" className="pick" aria-pressed={k === i} onClick={() => pick(k)}><span><b>{k + 1}. {x.name}</b><br /><span className="small muted">{q.e != null ? `${dtk(q.s)} - ${dtk(q.e)} dtk, ${HANDS[q.hand]}` : q.s != null ? `Mulai ${dtk(q.s)} dtk` : 'Belum ditandai'}</span></span><Status k={d ? 'ok' : k === i ? 'run' : 'off'}>{d ? 'Selesai' : q.e != null ? 'Belum ada area' : k === i ? 'Ditandai' : 'Belum'}</Status></button> })}</div></div>
      <Card title={`Aturan langkah ${i + 1}, ${steps[i].name}`}><div className="pad fields" style={{ display: 'grid', paddingTop: 0 }}><Select label="Tangan yang wajib masuk area" value={g.hand} onChange={(hand) => up({ hand })} disabled={!ok} options={Object.entries(HANDS)} /><Input label="Waktu minimal di area (dtk)" type="number" min="0.1" step="0.1" value={g.minSec} disabled={!ok} onChange={(v) => +v > 0 && up({ minSec: +v })} /><Input label="Target waktu (dtk)" type="number" min="0.5" step="0.1" value={g.target} disabled={!ok} onChange={(v) => +v > 0 && up({ target: +v })} /></div></Card>
      {issues.length > 0 && <p className="muted">Belum bisa dikirim. {issues[0]}{issues.length > 1 ? `, dan ${issues.length - 1} hal lagi` : ''}.</p>}
    </Page>
  )
}

export function Review({ id }) {
  const s = useStore()
  const m = s.masters.find((x) => x.id === id)
  if (!m) return <Page icon="list" title="Master tidak ditemukan" right={<Btn onClick={() => go('/master')}>Kembali</Btn>} />
  return <ReviewForm key={id} s={s} m={m} />
}
function ReviewForm({ s, m }) {
  const [note, setNote] = useState(''), [ask, setAsk] = useState(false), [need, setNeed] = useState(false)
  const job = jobOf(m.jobId), steps = masterSteps(job, m), p = usePlayer(m.id, m.dur), user = me(s), ok = can(user, 'setujui') && m.status === 'review'
  const i = Math.max(0, m.segs.findIndex((g) => g.s != null && p.t >= g.s && p.t < g.e)), old = activeMaster(s.masters, m.jobId, m.model)
  const yes = async () => { if (await approve(m.id)) { toast('Master disetujui'); go('/master') } }
  const [k, l] = MS[m.status]
  return (
    <Page icon="list" title={`${m.status === 'review' ? 'Review master' : 'Master'} ${job.name}`} sub={`${m.model}, dibuat oleh ${m.by}, ${tgl(m.at)} ${jam(m.at)}`} right={ok ? <><Btn onClick={async () => { if (!note.trim()) return setNeed(true); if (await giveBack(m.id, note.trim())) { toast('Dikembalikan'); go('/master') } }}>Kembalikan</Btn><Btn kind="main" onClick={() => (old ? setAsk(true) : yes())}>Setujui jadi master</Btn></> : <Status k={k}>{l}{m.approvedBy ? ` oleh ${m.approvedBy}` : ''}</Status>}>
      <div className="gw"><div className="gap"><Camera className="round" src={p.video} skeleton={!p.url} area={m.segs[i].area} label="Rekaman master"><span className="tag" style={{ left: 16, top: 16 }}>Langkah {i + 1}, {steps[i].name}</span></Camera>
        <SegBar segs={m.segs} dur={m.dur} t={p.t} cur={i} onPick={(n) => p.seek(m.segs[n].s)} />
        <input type="range" min="0" max={m.dur} step="0.1" value={p.t} onChange={(e) => p.seek(e.target.value)} aria-label="Posisi video" aria-valuetext={`${dtk(p.t)} detik`} />
        <div className="row"><Btn onClick={p.toggle}>{p.play ? 'Jeda' : 'Putar video'}</Btn><Btn onClick={() => go('/kotak/' + m.id)}>Kotak objek</Btn><span className="muted">Total 1 siklus {dtk(m.dur)} dtk, target {dtk(m.segs.reduce((a, g) => a + g.target, 0))} dtk</span></div>
        {m.status === 'review' && <Card title="Setelah disetujui"><div className="pad" style={{ paddingTop: 0 }}><p>Rekaman ini jadi satu-satunya master untuk {job.name}, {m.model}.</p>{old && <p className="muted">Master lama disimpan sebagai riwayat.</p>}</div></Card>}
        {ok && <><Input label="Catatan kalau dikembalikan" value={note} onChange={(v) => { setNote(v); setNeed(false) }} placeholder="Tulis bagian yang perlu diperbaiki" />{need && <p className="err" role="alert">Isi catatan dulu supaya pembuatnya tahu apa yang harus diperbaiki.</p>}</>}
        {m.status === 'review' && !ok && <p className="muted">Hanya GL dan SH yang bisa menyetujui master.</p>}</div>
        <Card title="Langkah dan area kerja"><ol className="steps">{steps.map((x, n) => { const g = m.segs[n]; return <li key={n} className={n === i ? 'on' : ''}><span className="no">{n + 1}</span><div><button className="link" style={{ textDecoration: 'none', minHeight: 24 }} onClick={() => p.seek(g.s)}>{x.name}</button><div className="small muted">{dtk(g.s)} - {dtk(g.e)} dtk, {HANDS[g.hand]}</div></div><span className="small muted">target {dtk(g.target)}</span></li> })}</ol></Card></div>
      {ask && <Modal title="Ganti master yang sekarang?" onClose={() => setAsk(false)}><p>{job.name}, {m.model} sudah punya master dari {tgl(old.at)}. Master itu disimpan sebagai riwayat dan tidak dipakai lagi.</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setAsk(false)}>Batal</Btn><Btn kind="main" onClick={yes}>Ganti master</Btn></div></Modal>}
    </Page>
  )
}

export function CameraPos({ jobId }) {
  const s = useStore()
  const id = jobOf(jobId) ? jobId : 'panoramic'
  return <CameraForm key={id} s={s} id={id} />
}
function CameraForm({ s, id }) {
  const job = jobOf(id), c = s.cameras.find((x) => x.jobId === id), ok = can(me(s), 'atur')
  const [url, setUrl] = useState(c?.url || ''), [area, setArea] = useState(job.area)
  const save = async (p, msg) => { if (await setCamera(id, { url: url.trim(), area, ...p })) toast(msg) }
  const [k, t, d] = !c?.ref ? ['cek', 'Posisi kamera belum disimpan', 'Isi alamat kamera, arahkan ke area kerja, lalu simpan foto acuan.'] : !c.on ? ['ng', 'Kamera mati', `Tidak ada gambar sejak ${jam(c.since)}. Pemantauan dijeda.`] : ['ok', 'Kamera menyala', 'Kalau kamera bergeser, pemantauan dijeda dan GL mendapat notifikasi.']
  return (
    <Page icon="pin" title="Posisi kamera" sub="Pastikan gambar live sama dengan foto acuan" right={<Select label="Kamera untuk job" value={id} onChange={(v) => go('/posisi/' + v)} options={jobOpts(s)} />}>
      <div className="g2"><div className="stack"><h2>Foto acuan</h2>{c?.ref ? <Camera className="round" skeleton={false} label="Foto acuan" /> : <div className="off round"><b>Belum ada foto acuan</b></div>}<p className="muted">{c?.ref ? `Disimpan ${tgl(c.ref.at)} oleh ${c.ref.by}` : 'Foto disimpan bersama posisi kamera.'}</p></div>
        <div className="stack"><h2>Gambar live</h2>{c?.on !== false ? <Camera className="round" skeleton={false} label="Gambar live" /> : <div className="off round"><b>Kamera mati</b><span className="muted">Periksa kabel jaringan dan daya kamera.</span></div>}</div></div>
      <Card className={{ ok: 'good', cek: 'warn', ng: 'bad' }[k]}><div className="pad row between" style={{ flexDirection: 'row' }}><div><Status k={k}>{t}</Status><p className="muted">{d}</p></div>
        {ok ? <div className="row">{c?.ref && <Btn onClick={async () => { if (await setCamera(id, { on: !c.on })) toast(c.on ? 'Kamera dimatikan' : 'Kamera dinyalakan') }}>{c.on ? 'Matikan kamera' : 'Nyalakan kamera'}</Btn>}<Btn kind="main" disabled={!url.trim()} onClick={() => save({ ref: true }, 'Posisi kamera disimpan')}>{c?.ref ? 'Ganti foto acuan' : 'Simpan posisi'}</Btn></div> : <span className="muted">Hanya Admin yang bisa mengatur kamera.</span>}</div></Card>
      <div className="fields"><Input label="Alamat kamera" value={url} onChange={setUrl} disabled={!ok} placeholder="Contoh: rtsp://alamat-kamera/stream" /><Input label="Area" value={area} onChange={setArea} disabled={!ok} placeholder="Contoh: Trim 2" /></div>
      {ok && c?.ref && <div><Btn disabled={!url.trim()} onClick={() => save({}, 'Data kamera disimpan')}>Simpan data kamera</Btn></div>}
    </Page>
  )
}

/** Hanya dibaca. Nama operator dan pergantiannya diatur di Henkaten Board. */
export function Operators() {
  const s = useStore(), { demo } = useSession()
  const today = useCycles({ from: new Date().setHours(0, 0, 0, 0) }), h = s.henkaten, time = (t) => `${tgl(t)} ${jam(t)}`
  const may = demo && can(me(s), 'anotasi')
  return (
    <Page icon="user" title="Operator" sub="Siapa yang sedang bekerja di tiap job, menurut Henkaten Board">
      <Card className={h.at ? '' : 'warn'}><div className="pad"><Status k={h.at ? (demo ? 'run' : 'ok') : 'cek'}>{!h.at ? 'Belum ada data dari Henkaten Board' : demo ? 'Memakai data contoh Henkaten Board' : 'Data dari Henkaten Board'}</Status>
        <p className="muted">{h.at ? `Terakhir diterima ${time(h.at)}. ` : ''}Pergantian operator dicatat di Henkaten Board dan berlaku di sini mulai siklus berikutnya.</p></div></Card>
      <Table cols={[{ t: 'Job' }, { t: 'Operator' }, { t: 'Nomor induk' }, { t: 'Shift' }, { t: 'Bekerja sejak' }, { t: 'Siklus hari ini', num: 1 }, ...(may ? [{}] : [])]} rows={s.jobs.map((j) => {
        const o = s.operators.find((x) => x.on && x.jobId === j.id), next = s.operators.some((x) => !x.on && x.jobId === j.id)
        return { key: j.id, cells: [j.name, o ? o.name : <span className="muted">Belum ada operator</span>, o?.nik || '-', o?.shift || '-', o?.since ? time(o.since) : '-', o ? today.filter((c) => c.operatorId === o.id && c.jobId === j.id).length : '-', ...(may ? [next && <button className="link" onClick={async () => { const n = await demoSwap(j.id); if (n) toast(`${n} bekerja mulai siklus berikutnya`) }}>Coba pergantian</button>] : [])] }
      })} />
      <h2>Riwayat pergantian</h2>
      <Table empty="Belum ada pergantian operator." cols={[{ t: 'Waktu' }, { t: 'Job' }, { t: 'Sebelumnya' }, { t: 'Pengganti' }]} rows={h.changes.map((c) => ({ key: c.id, cells: [time(c.at), jobOf(c.jobId)?.name || '-', c.from || '-', c.to || 'Tidak ada operator'] }))} />
    </Page>
  )
}

export function ModelAI() {
  const s = useStore()
  const [r, setR] = useState(s.rules), ok = can(me(s), 'atur'), num = (k) => (v) => setR({ ...r, [k]: v === '' ? '' : +v })
  const [ask, setAsk] = useState(false), cmp = useCompare(), { demo } = useSession()
  const bad = !(r.minSec > 0) || !(r.margin >= 0) || !(r.remindMin > 0) || !(r.escalateMin > r.remindMin)
  return (
    <Page icon="cpu" title="Model AI" sub="Aturan penilaian dan hasil perbandingan AI dengan GL" right={ok && <Btn kind="main" disabled={bad} onClick={async () => { if (await saveRules(r)) toast('Aturan disimpan') }}>Simpan aturan</Btn>}>
      <Card title="Aturan penilaian"><div className="pad" style={{ paddingTop: 0 }}><div className="fields"><Input label="Waktu minimal di area (dtk)" type="number" min="0.1" step="0.1" value={r.minSec} onChange={num('minSec')} disabled={!ok} hint="Untuk rekaman master baru" /><Input label="Kelonggaran area (persen)" type="number" min="0" max="50" value={r.margin} onChange={num('margin')} disabled={!ok} /><Select label="Kalau tangan tidak terlihat" value={r.hidden} onChange={(hidden) => setR({ ...r, hidden })} disabled={!ok} options={[['cek', 'Perlu dicek'], ['ng', 'NG']]} /><Input label="Kalau lewat target waktu" value="Catat saja, tetap OK" onChange={() => {}} disabled /></div>
        <div className="fields"><Input label="Ingatkan GL setelah (menit)" type="number" min="1" value={r.remindMin} onChange={num('remindMin')} disabled={!ok} /><Input label="Naik ke SH setelah (menit)" type="number" min="2" value={r.escalateMin} onChange={num('escalateMin')} disabled={!ok} /></div>{bad && <p className="err" role="alert">Isi angka yang benar. Waktu naik ke SH harus lebih lama dari waktu pengingat GL.</p>}</div></Card>
      <Training />
      <h2>Kecocokan AI dengan keputusan</h2>
      <Table cols={[{ t: 'Job' }, { t: 'Model' }, { t: 'Siklus', num: 1 }, { t: 'NG diputuskan GL', num: 1 }, { t: 'GL setuju NG', num: 1 }, { t: 'AI ragu', num: 1 }, { t: 'Status' }, {}]} rows={cmp.map((x) => { const k = x.jobId + '|' + x.model, m = activeMaster(s.masters, x.jobId, x.model), used = s.trial[k] === 'dipakai'; return { key: k, cells: [jobOf(x.jobId).name, x.model, x.n, x.ng, x.same, x.cek, <Status k={!m ? 'off' : used ? 'ok' : 'run'}>{!m ? 'Menunggu master' : used ? 'Dipakai' : 'Uji coba'}</Status>, m ? ok && <button className="link" onClick={() => setTrial(x.jobId, x.model, !used)}>{used ? 'Kembali ke uji coba' : 'Ubah jadi Dipakai'}</button> : <button className="link" onClick={() => go('/master')}>Buka master</button>] } })} />
      <p className="muted">Keputusan disimpan sebagai data latih tambahan dan tidak mengubah master. Hasil dikirim ke SW Observation setelah uji coba lulus. Pengirimannya belum tersambung.</p>
      {ok && demo && <div><Btn onClick={() => setAsk(true)}>Kembalikan data contoh</Btn></div>}
      {ask && <Modal title="Kembalikan data contoh?" onClose={() => setAsk(false)}><p>Semua keputusan, master, dan perubahan dihapus dan diganti data contoh awal.</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setAsk(false)}>Batal</Btn><Btn kind="ng" onClick={async () => { setAsk(false); if (await resetData()) toast('Data contoh dikembalikan') }}>Hapus dan kembalikan</Btn></div></Modal>}
    </Page>
  )
}

export function Users() {
  const s = useStore()
  const [ed, setEd] = useState(null), ok = can(me(s), 'atur')
  return (
    <Page icon="users" title="Pengguna dan hak akses" sub={`${s.users.filter((u) => !u.off).length} pengguna aktif`} right={ok && <Btn kind="main" onClick={() => setEd({ name: '', role: 'GL', area: 'Trim 2' })}>Tambah pengguna</Btn>}>
      <Table cols={[{ t: 'Nama' }, { t: 'Peran' }, { t: 'Area' }, { t: 'Terakhir masuk' }, {}]} rows={s.users.map((u) => ({ key: u.id, cells: [u.off ? `${u.name} (nonaktif)` : u.name, u.role, u.area, u.last ? `${tgl(u.last)} ${jam(u.last)}` : 'Belum pernah', ok && <button className="link" onClick={() => setEd(u)}>Ubah</button>] }))} />
      <h2>Hak akses per peran</h2>
      <Table cols={[{ t: 'Hak' }, ...ROLES.map((t) => ({ t }))]} rows={Object.entries(RIGHTS).map(([k, x]) => ({ key: k, cells: [x.label, ...ROLES.map((r) => { const y = x.roles.includes(r); return <Status key={r} k={y ? 'ok' : 'off'}>{y ? 'Boleh' : 'Tidak'}</Status> })] }))} />
      {ed && <UserForm s={s} u={ed} onClose={() => setEd(null)} />}
    </Page>
  )
}
function UserForm({ s, u, onClose }) {
  const [f, setF] = useState({ username: '', password: '', off: false, ...u }), up = (k) => (v) => setF({ ...f, [k]: v })
  const last = u.role === 'Admin' && !u.off && (f.role !== 'Admin' || f.off) && s.users.filter((x) => x.role === 'Admin' && !x.off).length === 1
  const save = async (e) => {
    e.preventDefault()
    const { id, name, role, area, off, username, password } = f
    if (last || !(await saveUser({ id, name, role, area, off, ...(!LOCAL && { username, ...(password && { password }) }) }))) return
    toast('Pengguna disimpan'); onClose()
  }
  return <Modal title={u.id ? 'Ubah pengguna' : 'Tambah pengguna'} onClose={onClose}><form onSubmit={save}><Input label="Nama" value={f.name} onChange={up('name')} required />
    {!LOCAL && <><Input label="Nama masuk" value={f.username} onChange={up('username')} required minLength={3} autoComplete="off" autoCapitalize="none" hint="Huruf kecil, angka, titik, atau garis" /><Input label={u.id ? 'Kata sandi baru (kosongkan kalau tidak diganti)' : 'Kata sandi awal'} type="password" value={f.password} onChange={up('password')} required={!u.id} minLength={8} autoComplete="new-password" hint="Minimal 8 huruf. Pengguna wajib menggantinya saat masuk." /></>}
    <Select label="Peran" value={f.role} onChange={up('role')} options={ROLES} /><Input label="Area" value={f.area} onChange={up('area')} required />
    {u.id && <Select label="Status" value={f.off ? 'off' : 'on'} onChange={(v) => up('off')(v === 'off')} options={[['on', 'Aktif'], ['off', 'Nonaktif, tidak bisa masuk']]} />}{last && <p className="err" role="alert">Harus ada minimal satu Admin yang aktif.</p>}<button className="btn b-main">Simpan</button></form></Modal>
}
