import { useEffect, useRef, useState } from 'react'
import { useStore, useTick, useCycles, useCompare, useSession, LOCAL, jobOf, me, newMaster, saveSeg, sendMaster, approve, giveBack, setCamera, saveSteps, importSteps, useVersion, newClip, saveMap, saveArea, removeArea, demoSwap, saveUser, saveRules, setTrial, putVideo, resetData } from '../store.js'
import { can, opens, isMaster, MENUS, readiness, annotationIssues, activeMaster, HANDS, stepsOf, masterSteps, RIGHTS, ROLES, dtk } from '../logic.js'
import { Page, Card, Icon, Btn, Status, Select, Input, Field, Camera, Table, Tabs, Modal, jam, tgl } from '../ui.jsx'
import { go, toast } from '../nav.js'
import { parseSequence, guessModel } from '../sequence.js'
import { usePlayer } from '../player.jsx'
import { TrainData, Detectors } from './label.jsx'
import { TaktForm, whenText } from './monitor.jsx'
import { sameArea } from '../tracker.js'
import { openVideo } from '../frames.js'

const jobOpts = (s) => s.jobs.map((j) => [j.id, j.name])
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
const MS = { approved: ['ok', 'Disetujui'], review: ['cek', 'Menunggu GL'], draft: ['off', 'Draf'], archived: ['off', 'Riwayat'] }

const PARTS = {
  urutan: ['Urutan kerja', 'Daftar langkah dan target waktunya, per model kendaraan. Satu versi dipakai, versi lain disimpan dan bisa dipakai lagi.'],
  standar: ['Master standar', 'Satu rekaman 1 siklus yang benar untuk tiap job dan model. Dari sini AI tahu urutan, waktu, dan area kerja setiap langkah, jadi cukup 1 video.'],
  latih: ['Data latih', 'Banyak rekaman yang dikotakkan supaya YOLO mengenal kaca, tangan, dan alat. Tidak dipakai sebagai acuan OK atau NG.'],
}
export function Masters({ tab: t0 }) {
  const s = useStore(), user = me(s), tab = PARTS[t0] ? t0 : 'urutan', ok = can(user, 'anotasi'), [imp, setImp] = useState(false)
  return (
    <Page icon="list" title="Anotasi dan master" sub={PARTS[tab][1]} right={ok && (tab === 'urutan' ? <Btn kind="main" onClick={() => setImp(true)}>Impor urutan kerja</Btn> : tab === 'standar' ? <Btn kind="main" onClick={() => go('/rekam')}>Rekam master standar</Btn> : <Btn kind="main" onClick={() => go('/latih')}>Tambah rekaman</Btn>)}>
      <Tabs base="master" cur={tab} list={Object.entries(PARTS).map(([k, v]) => [k, v[0]])} />
      {tab === 'urutan' ? <Versions s={s} ok={ok} /> : tab === 'standar' ? <Standards s={s} /> : <TrainData />}
      {imp && <ImportSteps s={s} onClose={() => setImp(false)} />}
    </Page>
  )
}

const vState = (s, v) => (s.jobs.find((j) => j.id === v.jobId)?.ver[v.model] === v.id ? ['ok', 'Dipakai'] : v.from ? ['off', 'Lama'] : ['run', 'Belum dipakai'])
const sum = (l) => l.reduce((a, x) => a + x.target, 0)
function Versions({ s, ok }) {
  const [see, setSee] = useState(null), [ask, setAsk] = useState(null), [takt, setTakt] = useState(null), [f, setF] = useState({ model: '', st: '' })
  const v = s.versions.find((x) => x.id === see)
  const rows = [...s.versions].filter((x) => (!f.model || x.model === f.model) && (!f.st || vState(s, x)[1] === f.st)).sort((a, b) => a.jobId.localeCompare(b.jobId) || a.model.localeCompare(b.model) || b.no - a.no)
  return <>
    <div className="row between"><div className="fields grow" style={{ maxWidth: 520 }}><Select label="Model kendaraan" value={f.model} onChange={(model) => setF({ ...f, model })} options={[['', 'Semua model'], ...s.models]} /><Select label="Status" value={f.st} onChange={(st) => setF({ ...f, st })} options={[['', 'Semua status'], 'Dipakai', 'Lama', 'Belum dipakai']} /></div>
      {s.plants.map((p) => <div key={p.id} className="row"><span>Takt time {p.name} <b>{String(+(p.takt / 60).toFixed(2)).replace('.', ',')} menit</b> <span className="muted">({dtk(p.takt)} dtk)</span></span>{ok && <Btn onClick={() => setTakt(p)}>Atur takt</Btn>}</div>)}</div>
    <Table empty="Tidak ada versi untuk pilihan ini." cols={[{ t: 'Job' }, { t: 'Model' }, { t: 'Versi' }, { t: 'Status' }, { t: 'Langkah', num: 1 }, { t: 'Total target', num: 1 }, { t: 'Masa pakai' }, { t: 'Dibuat' }, {}]} rows={rows.map((x) => { const [k, l] = vState(s, x); return { key: x.id, cells: [jobOf(x.jobId).name, x.model, <>{x.no}<div className="small muted">{x.name}</div></>, <Status k={k}>{l}</Status>, x.steps.length, `${dtk(sum(x.steps))} dtk`, !x.from ? '-' : `${tgl(x.from)} sampai ${l === 'Dipakai' ? 'sekarang' : x.to ? tgl(x.to) : '-'}`, <>{tgl(x.at)}<div className="small muted">{x.by}</div></>, <span className="row" style={{ flexWrap: 'nowrap' }}><button className="link" onClick={() => setSee(x.id)}>Lihat</button>{ok && l !== 'Dipakai' && <button className="link" onClick={() => setAsk(x)}>Pakai</button>}</span>] } })} />
    {v && <Modal wide title={`${v.model}, versi ${v.no}`} onClose={() => setSee(null)}><p className="muted">{v.name}. {v.steps.length} langkah, total target {dtk(sum(v.steps))} dtk.</p><StepTable steps={v.steps} /></Modal>}
    {ask && <Modal title={`Pakai versi ${ask.no} untuk ${ask.model}?`} onClose={() => setAsk(null)}><p>{UseNote(s, ask.jobId, ask.model, ask.id)}</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setAsk(null)}>Batal</Btn><Btn kind="main" onClick={async () => { if (await useVersion(ask.id)) { toast(`Versi ${ask.no} dipakai`); setAsk(null) } }}>Pakai versi ini</Btn></div></Modal>}
    {takt && <TaktForm plant={takt} onClose={() => setTakt(null)} />}
  </>
}
const StepTable = ({ steps }) => <div className="prev"><Table cols={[{ t: 'No', num: 1 }, { t: 'Langkah' }, { t: 'Varian' }, { t: 'Target (dtk)', num: 1 }]} rows={steps.map((x, i) => ({ key: i, cells: [i + 1, x.name, x.variant || 'Semua', dtk(x.target)] }))} /></div>
/** Akibat memakai sebuah versi, supaya jelas sebelum disetujui. */
function UseNote(s, jobId, model, id) {
  const back = id && s.masters.some((m) => m.ver === id && m.was === 'approved')
  return `Versi yang sekarang disimpan sebagai versi lama, bersama masternya. ${back ? 'Master standar untuk versi ini dipakai lagi.' : LOCAL ? 'Di demo ini master contoh dibuat otomatis, supaya urutannya langsung terlihat di Live.' : `${model} tidak dinilai sampai master standar untuk versi ini direkam dan disetujui.`}`
}

function Standards({ s }) {
  const [f, setF] = useState({ q: '', model: '', ready: '' }), rows = []
  for (const j of s.jobs) for (const model of s.models) {
    const all = s.masters.filter((m) => m.jobId === j.id && m.model === model && isMaster(m))
    for (const m of all.length ? all : [null]) rows.push({ j, model, m, r: readiness(s, j.id, model), key: j.id + model + (m?.id || '') })
  }
  const list = rows.filter((x) => x.j.name.toLowerCase().includes(f.q.toLowerCase()) && (!f.model || x.model === f.model) && (!f.ready || (x.r.ready && x.m?.status === 'approved' ? 'siap' : 'belum') === f.ready)), cams = opens(me(s), 'posisi')
  return <>
    <div className="fields"><Input label="Cari job" value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Ketik nama job" /><Select label="Model kendaraan" value={f.model} onChange={(model) => setF({ ...f, model })} options={[['', 'Semua model'], ...s.models]} /><Select label="Kesiapan AI" value={f.ready} onChange={(ready) => setF({ ...f, ready })} options={[['', 'Semua status'], ['siap', 'Siap'], ['belum', 'Belum']]} /></div>
    <Table cols={[{ t: 'Job' }, { t: 'Model' }, { t: 'Langkah', num: 1 }, { t: 'Posisi kamera' }, { t: 'Master' }, { t: 'Siap dipantau' }, {}]} rows={list.map(({ j, model, m, r, key }) => {
      const c = r.cam, ready = r.ready && m?.status === 'approved', cam = !c?.ref || !c.on
      const [t, to] = cam && cams ? [c ? 'Periksa kamera' : 'Atur mapping', c ? '/posisi/' + c.id : '/model/mapping'] : !m ? ['Rekam', `/rekam/${j.id}/${model}`] : m.status === 'draft' ? ['Lanjutkan', '/anotasi/' + m.id] : [m.status === 'review' ? 'Review' : 'Buka master', '/review/' + m.id]
      const [k, l] = m ? MS[m.status] : ['off', 'Belum ada']
      return { key, cells: [j.name, model, stepsOf(j, model).length, <Status k={!c?.ref ? 'off' : c.on ? 'ok' : 'ng'}>{!c?.ref ? 'Belum ada' : c.on ? 'Aktif' : 'Kamera mati'}</Status>, <Status k={k}>{m?.status === 'draft' && m.note ? 'Dikembalikan' : l}</Status>, <Status k={ready ? 'ok' : 'off'}>{ready ? 'Siap' : 'Belum'}</Status>, <button className="link" onClick={() => go(to)}>{t}</button>] }
    })} />
    <p className="muted">Job siap dipantau kalau kameranya aktif dan master standarnya sudah disetujui GL atau SH.</p>
  </>
}

/** Urutan kerja dari file CSV standar kerja, satu file untuk satu model kendaraan. */
function ImportSteps({ s, onClose }) {
  const [id, setId] = useState(s.jobs[0].id), [model, setModel] = useState(s.models[0]), [d, setD] = useState(null), [err, setErr] = useState(''), [name, setName] = useState(''), [use, setUse] = useState('ya')
  const pick = async (e) => {
    const f = e.target.files[0]
    setErr(''); setD(null)
    if (!f) return
    try {
      if (f.size > 2e6) throw new Error('File terlalu besar. Maksimal 2 MB.')
      const r = parseSequence(await f.arrayBuffer())
      setD({ ...r, file: f.name.slice(0, 120) }); setName(r.process || jobOf(id).name); setModel(guessModel(f.name, s.models) || model)
    } catch (x) { setErr(x.message) }
  }
  const total = d && sum(d.steps), plant = s.plants.find((p) => p.id === jobOf(id).plantId)
  const save = async (e) => { e.preventDefault(); if (d && await importSteps({ jobId: id, model, steps: d.steps, name, file: d.file, use: use === 'ya' })) { toast(use === 'ya' ? `Versi baru ${model} dipakai` : `Versi baru ${model} disimpan`); onClose() } }
  return <Modal wide title="Impor urutan kerja" onClose={onClose}><form onSubmit={save}>
    <Field label="File CSV urutan kerja" hint="Harus ada kolom Nama Elemen Kerja dan Kerja (detik). Satu file untuk satu model."><input type="file" accept=".csv,.tsv,.txt" onChange={pick} /></Field>
    {err && <p className="err" role="alert">{err}</p>}
    {d && <><div className="fields">{s.jobs.length > 1 && <Select label="Job" value={id} onChange={setId} options={jobOpts(s)} />}<Input label="Nama job" value={name} onChange={setName} required maxLength={80} /><Select label="Model kendaraan" value={model} onChange={setModel} options={s.models} /><Select label="Sesudah diimpor" value={use} onChange={setUse} options={[['ya', 'Langsung dipakai'], ['nanti', 'Simpan dulu']]} /></div>
      <p><b>{d.steps.length} langkah</b>, total target {dtk(total)} dtk. Takt time {plant.name} {dtk(plant.takt)} dtk.{total > plant.takt ? ' Total target lebih lama dari takt time.' : ''}</p>
      <StepTable steps={d.steps} />
      <p className="muted">{use === 'ya' ? UseNote(s, id, model) : 'Versi ini disimpan dengan status Belum dipakai. Penilaian tidak berubah.'}</p></>}
    <p className="muted">{LOCAL ? 'Isi file hanya disimpan di browser ini, tidak dikirim ke mana pun.' : 'Isi file disimpan di server QualityCheckAI.'}</p>
    <div className="row" style={{ justifyContent: 'flex-end' }}><Btn onClick={onClose}>Batal</Btn><button className="btn b-main" disabled={!d}>Simpan</button></div></form></Modal>
}

export function Record({ jobId, model: m0, clip }) {
  const s = useStore()
  const [id, setId] = useState(jobOf(jobId) ? jobId : s.jobs[0].id)
  const [model, setModel] = useState(s.models.includes(m0) ? m0 : s.models[0])
  const [src, setSrc] = useState('contoh')
  const [stream, setStream] = useState(null)
  const [rec, setRec] = useState(null)
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const vid = useRef()
  useTick(rec ? 100 : 5000)
  const job = jobOf(id), steps = stepsOf(job, model), cam = s.cameras.find((c) => c.jobId === id), ready = clip || (cam?.ref && cam.on)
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
    if (!clip && dur < steps.length * 0.5) { setErr('Rekaman terlalu pendek untuk 1 siklus. Lanjutkan merekam sampai semua langkah selesai.'); return }
    let blob
    if (rec.mr) blob = await new Promise((ok) => { rec.mr.onstop = () => ok(new Blob(rec.chunks, { type: rec.mr.mimeType })); rec.mr.stop() })
    setRec(null)
    const mid = clip ? await newClip({ jobId: id, model, dur, name: `Rekaman ${tgl(Date.now())} ${jam(Date.now())}` }) : await newMaster(id, model, dur)
    if (!mid) return
    if (blob) await putVideo(mid, blob)
    go((clip ? '/kotak/' : '/anotasi/') + mid)
  }
  const upload = async (e) => {
    const files = [...e.target.files]
    let n = 0
    setErr(''); setBusy(true)
    for (const f of files) try {
      const type = f.type.split(';')[0]
      if (!['video/mp4', 'video/webm'].includes(type)) throw new Error('hanya MP4 dan WebM yang bisa dipakai')
      const v = await openVideo(f), d = v.duration
      URL.revokeObjectURL(v.src)
      if (!Number.isFinite(d)) throw new Error('lama videonya tidak terbaca')
      const mid = await newClip({ jobId: id, model, dur: +d.toFixed(1), name: f.name.slice(0, 120) })
      if (mid && await putVideo(mid, f)) n++
    } catch (x) { setErr(`${f.name}: ${x.message}`) }
    setBusy(false)
    if (n) toast(`${n} video ditambahkan`)
    if (n === files.length) go('/master/latih')
  }
  const locked = s.masters.some((m) => m.jobId === id && m.model === model && isMaster(m))
  return (
    <Page icon="list" title={clip ? 'Tambah rekaman data latih' : 'Rekam master standar'} sub={clip ? 'Untuk melatih YOLO. Boleh banyak video, dengan operator dan cahaya yang berbeda' : 'Rekam 1 siklus yang benar sebagai acuan penilaian'} right={<Btn onClick={() => go(clip ? '/master/latih' : '/master/standar')}>Kembali</Btn>}>
      <div className="fields"><Select label="Job" value={id} onChange={setId} options={jobOpts(s)} disabled={!!rec} /><Select label="Model kendaraan" value={model} onChange={setModel} options={s.models} disabled={!!rec} /><Select label="Sumber gambar" value={src} onChange={pickSrc} disabled={!!rec} options={[['contoh', 'Gambar contoh'], ['kamera', 'Kamera perangkat ini']]} /></div>
      <div className="gw"><div className="gap">
        <Camera className="round" skeleton={!stream} src={stream && <video ref={vid} autoPlay muted playsInline />} label="Gambar kamera untuk direkam">{rec && <div className="tags"><span className="tag big"><span className="dot" style={{ background: 'var(--ng)' }} />{dtk((Date.now() - rec.at) / 1000)} dtk</span></div>}</Camera>
        <Card className={ready ? 'good' : 'warn'}><div className="pad">{!clip && <Status k={ready ? 'ok' : 'cek'}>{ready ? 'Posisi kamera sudah disimpan' : cam?.ref ? 'Kamera mati' : 'Posisi kamera belum ada'}</Status>}
          <p className="muted">{clip ? 'Rekam dari kamera, atau pilih beberapa file video sekaligus. Setelah itu tandai objeknya dengan kotak.' : `Rekam dari awal sampai akhir 1 siklus yang benar. Rekaman ini jadi acuan AI untuk ${job.name}, ${model}.`}</p>{clip && okRole && !rec && <Field label="File video (MP4 atau WebM)"><input type="file" multiple accept="video/mp4,video/webm" disabled={busy} onChange={upload} /></Field>}{busy && <p role="status">Menyimpan video...</p>}{!clip && activeMaster(s.masters, id, model) && <p>Job dan model ini sudah punya master. Master lama tetap dipakai sampai yang baru disetujui.</p>}{err && <p className="err" role="alert">{err}</p>}
          <div className="row">{!ready ? (opens(me(s), 'posisi') ? <Btn kind="main" onClick={() => go(cam ? '/posisi/' + cam.id : '/model/mapping')}>{cam ? 'Buka posisi kamera' : 'Buka mapping'}</Btn> : <span className="muted">Minta Admin mengatur kameranya dulu.</span>) : rec ? <Btn kind="ng" onClick={stop}>Selesai rekam</Btn> : <Btn kind="main" onClick={start} disabled={!okRole || busy || (!clip && !steps.length)}>Mulai rekam</Btn>}{!okRole && <span className="muted">Peran kamu tidak bisa merekam.</span>}</div></div></Card></div>
        {!clip && <Card title="Langkah kerja" icon="list" right={<span className="small muted">{steps.length} langkah</span>}><ol className="steps">{steps.map((x, i) => <li key={i}><span className="no">{i + 1}</span><div><b>{x.name}</b><div className="small muted">{HANDS[x.hand]}{x.variant ? `, ${x.variant}` : ""}</div></div><span className="small muted">target {dtk(x.target)}</span></li>)}</ol>
          <div className="pad"><div><Btn onClick={() => setEdit(true)} disabled={locked || !okRole || !!rec}>Ubah langkah</Btn></div>{locked && <p className="small muted">Langkah dikunci karena sudah dipakai rekaman master. Impor versi baru untuk menggantinya.</p>}</div></Card>}</div>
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
  if (!m || m.status !== 'draft') return <Page icon="list" title="Draf tidak ditemukan" sub="Anotasi ini sudah dikirim atau tidak ada." right={<Btn onClick={() => go('/master/standar')}>Kembali ke master standar</Btn>} />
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
    <Page icon="list" title={`Anotasi ${job.name}`} sub={`${m.model}, 1 siklus, ${done} dari ${steps.length} langkah selesai`} right={<><Btn onClick={() => { toast('Draf disimpan'); go('/master/standar') }}>Simpan draf</Btn><Btn kind="main" disabled={!!issues.length || !ok} onClick={async () => { if (await sendMaster(m.id)) { toast('Dikirim ke GL'); go('/master/standar') } }}>Kirim ke GL</Btn></>}>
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
      <Card title={`Aturan langkah ${i + 1}, ${steps[i].name}`}><div className="pad" style={{ paddingTop: 0 }}><div className="fields"><Select label="AI mulai mengecek langkah ini" value={g.when || 'tangan'} disabled={!ok} onChange={(when) => up({ when, ...(when === 'objek' && !g.obj && { obj: (s.labels.find((l) => l.id === 'l4') || s.labels[0]).id }) })} options={[['tangan', 'Saat tangan masuk area kerja'], ['objek', 'Saat objek ada di area kerja'], ['urut', 'Langsung sesudah langkah sebelumnya']]} />{g.when === 'objek' && <Select label="Objek yang ditunggu" value={g.obj} disabled={!ok} onChange={(obj) => up({ obj })} options={s.labels.map((l) => [l.id, l.name])} />}<Select label="Tangan yang wajib masuk area" value={g.hand} onChange={(hand) => up({ hand })} disabled={!ok} options={Object.entries(HANDS)} /><Input label="Waktu minimal di area (dtk)" type="number" min="0.1" step="0.1" value={g.minSec} disabled={!ok} onChange={(v) => +v > 0 && up({ minSec: +v })} /><Input label="Target waktu (dtk)" type="number" min="0.5" step="0.1" value={g.target} disabled={!ok} onChange={(v) => +v > 0 && up({ target: +v })} /></div>
        <p className="small muted">Langkah {i + 1} dicek {whenText(g, s.labels)}. Selesai kalau tangan sudah {dtk(g.minSec)} detik di area, lalu keluar area selama {dtk(s.rules.leaveSec)} detik atau langkah berikutnya mulai.{sameArea(m.segs).includes(i) ? ' Areanya hampir sama dengan langkah sebelumnya, jadi AI sulit tahu kapan pindah. Pakai pemicu objek kalau bisa.' : ''}</p></div></Card>
      {issues.length > 0 && <p className="muted">Belum bisa dikirim. {issues[0]}{issues.length > 1 ? `, dan ${issues.length - 1} hal lagi` : ''}.</p>}
    </Page>
  )
}

export function Review({ id }) {
  const s = useStore()
  const m = s.masters.find((x) => x.id === id)
  if (!m) return <Page icon="list" title="Master tidak ditemukan" right={<Btn onClick={() => go('/master/standar')}>Kembali</Btn>} />
  return <ReviewForm key={id} s={s} m={m} />
}
function ReviewForm({ s, m }) {
  const [note, setNote] = useState(''), [ask, setAsk] = useState(false), [need, setNeed] = useState(false)
  const job = jobOf(m.jobId), steps = masterSteps(job, m), p = usePlayer(m.id, m.dur), user = me(s), ok = can(user, 'setujui') && m.status === 'review'
  const i = Math.max(0, m.segs.findIndex((g) => g.s != null && p.t >= g.s && p.t < g.e)), old = activeMaster(s.masters, m.jobId, m.model)
  const yes = async () => { if (await approve(m.id)) { toast('Master disetujui'); go('/master/standar') } }
  const [k, l] = MS[m.status]
  return (
    <Page icon="list" title={`${m.status === 'review' ? 'Review master' : 'Master'} ${job.name}`} sub={`${m.model}, dibuat oleh ${m.by}, ${tgl(m.at)} ${jam(m.at)}`} right={ok ? <><Btn onClick={async () => { if (!note.trim()) return setNeed(true); if (await giveBack(m.id, note.trim())) { toast('Dikembalikan'); go('/master/standar') } }}>Kembalikan</Btn><Btn kind="main" onClick={() => (old ? setAsk(true) : yes())}>Setujui jadi master</Btn></> : <Status k={k}>{l}{m.approvedBy ? ` oleh ${m.approvedBy}` : ''}</Status>}>
      <div className="gw"><div className="gap"><Camera className="round" src={p.video} skeleton={!p.url} area={m.segs[i].area} label="Rekaman master"><span className="tag" style={{ left: 16, top: 16 }}>Langkah {i + 1}, {steps[i].name}</span></Camera>
        <SegBar segs={m.segs} dur={m.dur} t={p.t} cur={i} onPick={(n) => p.seek(m.segs[n].s)} />
        <input type="range" min="0" max={m.dur} step="0.1" value={p.t} onChange={(e) => p.seek(e.target.value)} aria-label="Posisi video" aria-valuetext={`${dtk(p.t)} detik`} />
        <div className="row"><Btn onClick={p.toggle}>{p.play ? 'Jeda' : 'Putar video'}</Btn><Btn onClick={() => go('/kotak/' + m.id)}>Kotak objek</Btn><span className="muted">Total 1 siklus {dtk(m.dur)} dtk, target {dtk(m.segs.reduce((a, g) => a + g.target, 0))} dtk</span></div>
        {m.status === 'review' && <Card title="Setelah disetujui"><div className="pad" style={{ paddingTop: 0 }}><p>Rekaman ini jadi satu-satunya master untuk {job.name}, {m.model}.</p>{old && <p className="muted">Master lama disimpan sebagai riwayat.</p>}</div></Card>}
        {ok && <><Input label="Catatan kalau dikembalikan" value={note} onChange={(v) => { setNote(v); setNeed(false) }} placeholder="Tulis bagian yang perlu diperbaiki" />{need && <p className="err" role="alert">Isi catatan dulu supaya pembuatnya tahu apa yang harus diperbaiki.</p>}</>}
        {m.status === 'review' && !ok && <p className="muted">Hanya GL dan SH yang bisa menyetujui master.</p>}</div>
        <Card title="Langkah dan area kerja"><ol className="steps">{steps.map((x, n) => { const g = m.segs[n]; return <li key={n} className={n === i ? 'on' : ''}><span className="no">{n + 1}</span><div><button className="link" style={{ textDecoration: 'none', minHeight: 24 }} onClick={() => p.seek(g.s)}>{x.name}</button><div className="small muted">{dtk(g.s)} - {dtk(g.e)} dtk, {HANDS[g.hand]}. Dicek {whenText(g, s.labels)}</div></div><span className="small muted">target {dtk(g.target)}</span></li> })}</ol></Card></div>
      {ask && <Modal title="Ganti master yang sekarang?" onClose={() => setAsk(false)}><p>{job.name}, {m.model} sudah punya master dari {tgl(old.at)}. Master itu disimpan sebagai riwayat dan tidak dipakai lagi.</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setAsk(false)}>Batal</Btn><Btn kind="main" onClick={yes}>Ganti master</Btn></div></Modal>}
    </Page>
  )
}

export function CameraPos({ jobId: camId }) {
  const s = useStore(), c = s.cameras.find((x) => x.id === camId || x.jobId === camId) || s.cameras[0]
  if (!c) return <Page icon="pin" title="Posisi kamera" sub="Belum ada kamera" right={<Btn kind="main" onClick={() => go('/model/mapping')}>Buka mapping</Btn>} />
  return <CameraForm key={c.id} s={s} c={c} />
}
function CameraForm({ s, c }) {
  const id = c.id, job = jobOf(c.jobId), ok = can(me(s), 'atur')
  const [url, setUrl] = useState(c.url || '')
  const save = async (p, msg) => { if (await setCamera(id, { url: url.trim(), ...p })) toast(msg) }
  const [k, t, d] = !c.ref ? ['cek', 'Posisi kamera belum disimpan', 'Arahkan kamera ke area kerja, lalu simpan foto acuan.'] : !c.on ? ['ng', 'Kamera mati', `Tidak ada gambar sejak ${jam(c.since)}. Pemantauan dijeda.`] : ['ok', 'Kamera menyala', 'Kalau kamera bergeser, pemantauan dijeda dan GL mendapat notifikasi.']
  return (
    <Page icon="pin" title="Posisi kamera" sub={job ? `Dipakai untuk job ${job.name}. Gambar live harus sama dengan foto acuan.` : 'Kamera ini belum dipasangkan ke job.'} right={<><Select label="Kamera" value={id} onChange={(v) => go('/posisi/' + v)} options={s.cameras.map((x) => [x.id, x.name])} /><Btn onClick={() => go('/model/mapping')}>Buka mapping</Btn></>}>
      <div className="g2"><div className="stack"><h2>Foto acuan</h2>{c.ref ? <Camera className="round" skeleton={false} label="Foto acuan" /> : <div className="off round"><b>Belum ada foto acuan</b></div>}<p className="muted">{c.ref ? `Disimpan ${tgl(c.ref.at)} oleh ${c.ref.by}` : 'Foto disimpan bersama posisi kamera.'}</p></div>
        <div className="stack"><h2>Gambar live</h2>{c.on || !c.ref ? <Camera className="round" skeleton={false} label="Gambar live" /> : <div className="off round"><b>Kamera mati</b><span className="muted">Periksa kabel jaringan dan daya kamera.</span></div>}</div></div>
      <Card className={{ ok: 'good', cek: 'warn', ng: 'bad' }[k]}><div className="pad row between" style={{ flexDirection: 'row' }}><div><Status k={k}>{t}</Status><p className="muted">{d}</p></div>
        {ok && <div className="row">{c.ref && <Btn onClick={async () => { if (await setCamera(id, { on: !c.on })) toast(c.on ? 'Kamera dimatikan' : 'Kamera dinyalakan') }}>{c.on ? 'Matikan kamera' : 'Nyalakan kamera'}</Btn>}<Btn kind="main" disabled={!url.trim()} onClick={() => save({ ref: true, on: true }, 'Posisi kamera disimpan')}>{c.ref ? 'Ganti foto acuan' : 'Simpan posisi'}</Btn></div>}</div></Card>
      <div className="fields"><Input label="Alamat kamera" value={url} onChange={setUrl} disabled={!ok} placeholder="Contoh: rtsp://alamat-kamera/stream" /></div>
      {ok && c.ref && <div><Btn disabled={!url.trim()} onClick={() => save({}, 'Alamat kamera disimpan')}>Simpan alamat</Btn></div>}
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

const AI = {
  mapping: ['Mapping', 'Kamera mana memantau job apa, dan memakai model AI yang mana'],
  yolo: ['Model YOLO', 'Model yang mengenali objek di gambar. Hasil latihan baru dipasang di sini'],
  aturan: ['Aturan penilaian', 'Kapan AI mengecek langkah, dan kapan hasilnya OK, NG, atau Perlu dicek'],
  uji: ['Uji kecocokan', 'Membandingkan hasil AI dengan keputusan GL, untuk menentukan AI sudah layak dipakai'],
}
export function ModelAI({ tab: t0 }) {
  const s = useStore(), tab = AI[t0] ? t0 : 'mapping', [ed, setEd] = useState(null)
  return (
    <Page icon="cpu" title="Model AI" sub={AI[tab][1]} right={tab === 'mapping' && <Btn kind="main" onClick={() => setEd({ name: '', url: '', jobId: '', aiId: 'bawaan' })}>Tambah kamera</Btn>}>
      <Tabs base="model" cur={tab} list={Object.entries(AI).map(([k, v]) => [k, v[0]])} />
      {tab === 'mapping' ? <Mapping s={s} onEdit={setEd} /> : tab === 'yolo' ? <Detectors /> : tab === 'aturan' ? <Rules s={s} /> : <Match s={s} />}
      {ed && <MapForm s={s} c={ed} onClose={() => setEd(null)} />}
    </Page>
  )
}
const aiName = (s, id) => s.detectors.find((d) => d.id === id)?.name || 'YOLOX-Tiny bawaan'
function Mapping({ s, onEdit }) {
  const free = s.jobs.filter((j) => !s.cameras.some((c) => c.jobId === j.id))
  return <>
    <Table empty="Belum ada kamera." cols={[{ t: 'Kamera' }, { t: 'Job' }, { t: 'Model AI' }, { t: 'Status kamera' }, ...s.models.map((m) => ({ t: `Siap ${m}` })), {}]} rows={s.cameras.map((c) => ({ key: c.id, cells: [c.name, jobOf(c.jobId)?.name || <span className="muted">Belum dipasangkan</span>, aiName(s, c.aiId), <Status k={!c.ref ? 'cek' : c.on ? 'ok' : 'ng'}>{!c.ref ? 'Posisi belum disimpan' : c.on ? 'Menyala' : 'Mati'}</Status>,
      ...s.models.map((m) => { const r = c.jobId && readiness(s, c.jobId, m); return !r ? '-' : <Status k={r.ready ? 'ok' : 'off'}>{r.ready ? 'Siap' : r.master ? 'Belum' : 'Belum ada master'}</Status> }),
      <span className="row" style={{ flexWrap: 'nowrap' }}><button className="link" onClick={() => onEdit(c)}>Ubah</button><button className="link" onClick={() => go('/posisi/' + c.id)}>Posisi</button></span>] }))} />
    {free.length > 0 && <Card className="warn"><div className="pad"><Status k="cek">Job tanpa kamera</Status><p className="muted">{free.map((j) => j.name).join(', ')} belum dipantau karena belum dipasangkan ke kamera.</p></div></Card>}
    <p className="muted">Satu job memakai satu kamera. Model AI yang dipilih dipakai saat membantu membuat kotak objek, dan dikirim ke program AI. Penilaian di Live masih simulasi.</p>
  </>
}
function MapForm({ s, c, onClose }) {
  const [f, setF] = useState({ name: c.name, url: c.url || '', jobId: c.jobId || '', aiId: c.aiId }), up = (k) => (v) => setF({ ...f, [k]: v }), moved = c.id && c.ref && f.jobId !== (c.jobId || '')
  return <Modal title={c.id ? 'Ubah mapping' : 'Tambah kamera'} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); const id = await saveMap({ ...f, id: c.id }); if (id) { toast('Mapping disimpan'); onClose(); if (!c.id || moved) go('/posisi/' + (c.id || id)) } }}>
    <Input label="Nama kamera" value={f.name} onChange={up('name')} required maxLength={60} placeholder="Contoh: Kamera Prepare Glass" /><Input label="Alamat kamera" value={f.url} onChange={up('url')} required placeholder="Contoh: rtsp://alamat-kamera/stream" />
    <Select label="Job yang dipantau" value={f.jobId} onChange={up('jobId')} options={[['', 'Belum dipasangkan'], ...s.jobs.map((j) => { const o = s.cameras.find((x) => x.jobId === j.id && x.id !== c.id); return [j.id, o ? `${j.name} (memakai ${o.name})` : j.name] })]} />
    <Select label="Model AI" value={f.aiId} onChange={up('aiId')} options={[['bawaan', 'YOLOX-Tiny bawaan'], ...s.detectors.map((d) => [d.id, `${d.name}, ${tgl(d.at)}`])]} />
    {moved && <p className="muted">Foto acuan dibuat untuk job lama, jadi posisi kamera perlu disimpan ulang.</p>}{!c.id && <p className="muted">Setelah disimpan, lanjutkan dengan menyimpan posisi kameranya.</p>}<button className="btn b-main">Simpan</button></form></Modal>
}
function Rules({ s }) {
  const [r, setR] = useState(s.rules), num = (k) => (v) => setR({ ...r, [k]: v === '' ? '' : +v }), [ask, setAsk] = useState(false), { demo } = useSession()
  const bad = !(r.minSec > 0) || !(r.margin >= 0) || !(r.leaveSec > 0) || !(r.skipSec > 0) || !(r.remindMin > 0) || !(r.escalateMin > r.remindMin)
  const F = (label, k, hint, p) => <Input label={label} type="number" min="0.1" step="0.1" value={r[k]} onChange={num(k)} hint={hint} {...p} />
  return <form className="gap" onSubmit={async (e) => { e.preventDefault(); if (await saveRules(r)) toast('Aturan disimpan') }}>
    <div className="g2"><Card title="Kapan AI mengecek langkah" icon="timer"><ol className="steps">{[['Langkah mulai', 'Saat tangan masuk area kerja langkah itu. Bisa diganti per langkah di master standar: saat objek terlihat, atau langsung sesudah langkah sebelumnya.'], ['Langkah selesai', 'Tangan sudah cukup lama di area, lalu keluar area atau langkah berikutnya mulai.'], ['Langkah terlewat', 'Langkah sesudahnya sudah terdeteksi, padahal langkah ini belum dikerjakan. Hasilnya NG.']].map(([a, b], i) => <li key={a}><span className="no">{i + 1}</span><div><b>{a}</b><div className="small muted">{b}</div></div></li>)}</ol>
      <div className="pad"><div className="fields">{F('Dianggap keluar area setelah (dtk)', 'leaveSec')}{F('Dianggap terlewat setelah (dtk)', 'skipSec')}</div><p className="small muted">Angka ini masih patokan awal. Perlu dicocokkan dengan video asli dari line.</p></div></Card>
    <Card title="Hasil setiap langkah" icon="putus"><div className="pad"><div className="fields">{F('Waktu minimal tangan di area (dtk)', 'minSec', 'Kurang dari ini NG. Berlaku untuk master baru.')}{F('Kelonggaran area (persen)', 'margin', 'Area kerja diperlebar sedikit.', { min: 0, max: 50 })}<Select label="Kalau tangan tidak terlihat" value={r.hidden} onChange={(hidden) => setR({ ...r, hidden })} options={[['cek', 'Perlu dicek'], ['ng', 'NG']]} /></div>
      <h3>Kalau GL belum memutuskan</h3><div className="fields">{F('Ingatkan GL setelah (menit)', 'remindMin', '', { min: 1, step: 1 })}{F('Naik ke SH setelah (menit)', 'escalateMin', '', { min: 2, step: 1 })}</div>
      <p className="small muted">Lewat takt time dicatat di kolom CT Judgement dan tidak mengubah hasil kualitas.</p></div></Card></div>
    {bad && <p className="err" role="alert">Isi angka yang benar. Waktu naik ke SH harus lebih lama dari waktu pengingat GL.</p>}
    <div className="row"><button className="btn b-main" disabled={bad}>Simpan aturan</button>{demo && <Btn onClick={() => setAsk(true)}>Kembalikan data contoh</Btn>}</div>
    {ask && <Modal title="Kembalikan data contoh?" onClose={() => setAsk(false)}><p>Semua keputusan, master, dan perubahan dihapus dan diganti data contoh awal.</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setAsk(false)}>Batal</Btn><Btn kind="ng" onClick={async () => { setAsk(false); if (await resetData()) toast('Data contoh dikembalikan') }}>Hapus dan kembalikan</Btn></div></Modal>}
  </form>
}
function Match({ s }) {
  const cmp = useCompare()
  return <><Table cols={[{ t: 'Job' }, { t: 'Model' }, { t: 'Siklus', num: 1 }, { t: 'NG diputuskan GL', num: 1 }, { t: 'GL setuju NG', num: 1 }, { t: 'AI ragu', num: 1 }, { t: 'Status' }, {}]} rows={cmp.map((x) => { const k = x.jobId + '|' + x.model, m = activeMaster(s.masters, x.jobId, x.model), used = s.trial[k] === 'dipakai'; return { key: k, cells: [jobOf(x.jobId).name, x.model, x.n, x.ng, x.same, x.cek, <Status k={!m ? 'off' : used ? 'ok' : 'run'}>{!m ? 'Menunggu master' : used ? 'Dipakai' : 'Uji coba'}</Status>, m ? <button className="link" onClick={() => setTrial(x.jobId, x.model, !used)}>{used ? 'Kembali ke uji coba' : 'Ubah jadi Dipakai'}</button> : <button className="link" onClick={() => go('/master/standar')}>Buka master</button>] } })} />
    <p className="muted">Keputusan GL tidak mengubah master. Hasil dikirim ke SW Observation setelah uji coba lulus. Pengirimannya belum tersambung.</p></>
}

const U = { akun: 'Pengguna', area: 'Area dan job', peran: 'Hak per peran' }
const LABEL = { live: 'Live', kamera: 'Semua kamera', keputusan: 'Keputusan', notifikasi: 'Notifikasi', riwayat: 'Riwayat', master: 'Anotasi dan master', posisi: 'Posisi kamera', model: 'Model AI', operator: 'Operator', pengguna: 'Pengguna' }
const areaText = (s, u) => (u.role === 'Admin' || !u.areas ? 'Semua area' : u.areas.map((a) => s.areas.find((x) => x.id === a)?.name).filter(Boolean).join(', ') || 'Belum ada area')
const YesNo = (y) => <Status k={y ? 'ok' : 'off'}>{y ? 'Boleh' : 'Tidak'}</Status>
export function Users({ tab: t0 }) {
  const s = useStore(), tab = U[t0] ? t0 : 'akun', [ed, setEd] = useState(null), [ar, setAr] = useState(null)
  return (
    <Page icon="users" title="Pengguna dan hak akses" sub={{ akun: `${s.users.filter((u) => !u.off).length} pengguna aktif`, area: 'Pengguna hanya melihat job yang ada di areanya', peran: 'Peran menentukan menu yang terbuka dan tindakan yang boleh dilakukan' }[tab]} right={tab === 'akun' ? <Btn kind="main" onClick={() => setEd({ name: '', role: 'GL', areas: [] })}>Tambah pengguna</Btn> : tab === 'area' && <Btn kind="main" onClick={() => setAr({ name: '', jobIds: [] })}>Tambah area</Btn>}>
      <Tabs base="pengguna" cur={tab} list={Object.entries(U)} />
      {tab === 'akun' && <Table cols={[{ t: 'Nama' }, { t: 'Peran' }, { t: 'Area' }, { t: 'Terakhir masuk' }, {}]} rows={s.users.map((u) => ({ key: u.id, cells: [u.off ? `${u.name} (nonaktif)` : u.name, u.role, areaText(s, u), u.last ? `${tgl(u.last)} ${jam(u.last)}` : 'Belum pernah', <button className="link" onClick={() => setEd(u)}>Ubah</button>] }))} />}
      {tab === 'area' && <><Table empty="Belum ada area." cols={[{ t: 'Area' }, { t: 'Job di area ini' }, { t: 'Pengguna' }, {}]} rows={s.areas.map((a) => ({ key: a.id, cells: [a.name, a.jobIds.map((j) => jobOf(j)?.name).filter(Boolean).join(', ') || <span className="muted">Belum ada job</span>, s.users.filter((u) => u.areas?.includes(a.id)).map((u) => u.name).join(', ') || '-', <button className="link" onClick={() => setAr(a)}>Ubah</button>] }))} /><p className="muted">Admin selalu melihat semua area. Satu job boleh masuk ke beberapa area.</p></>}
      {tab === 'peran' && <><h2>Menu yang terbuka</h2><Table cols={[{ t: 'Menu' }, ...ROLES.map((t) => ({ t }))]} rows={Object.entries(LABEL).map(([k, t]) => ({ key: k, cells: [t, ...ROLES.map((x) => YesNo(MENUS[k].includes(x)))] }))} />
        <h2>Tindakan</h2><Table cols={[{ t: 'Hak' }, ...ROLES.map((t) => ({ t }))]} rows={Object.entries(RIGHTS).map(([k, x]) => ({ key: k, cells: [x.label, ...ROLES.map((y) => YesNo(x.roles.includes(y)))] }))} /></>}
      {ed && <UserForm s={s} u={ed} onClose={() => setEd(null)} />}{ar && <AreaForm s={s} a={ar} onClose={() => setAr(null)} />}
    </Page>
  )
}
const Checks = ({ label, list, value, onChange, disabled, empty }) => <fieldset className="checks" disabled={disabled}><legend>{label}</legend>{list.map(([id, t]) => <label key={id}><input type="checkbox" checked={value.includes(id)} onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((x) => x !== id))} />{t}</label>)}{!list.length && <span className="muted">{empty}</span>}</fieldset>
function AreaForm({ s, a, onClose }) {
  const [name, setName] = useState(a.name), [jobIds, setJobs] = useState(a.jobIds)
  return <Modal title={a.id ? 'Ubah area' : 'Tambah area'} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); if (await saveArea({ id: a.id, name, jobIds })) { toast('Area disimpan'); onClose() } }}><Input label="Nama area" value={name} onChange={setName} required maxLength={60} placeholder="Contoh: Trim 2" />
    <Checks label="Job yang bisa diakses" list={jobOpts(s)} value={jobIds} onChange={setJobs} empty="Belum ada job." />
    <div className="row between">{a.id ? <Btn onClick={async () => { if (await removeArea(a.id)) { toast('Area dihapus'); onClose() } }}>Hapus area</Btn> : <span />}<button className="btn b-main">Simpan</button></div></form></Modal>
}
function UserForm({ s, u, onClose }) {
  const [f, setF] = useState({ username: '', password: '', off: false, ...u }), up = (k) => (v) => setF({ ...f, [k]: v }), all = f.role === 'Admin' || f.areas === null
  const last = u.role === 'Admin' && !u.off && (f.role !== 'Admin' || f.off) && s.users.filter((x) => x.role === 'Admin' && !x.off).length === 1
  const save = async (e) => {
    e.preventDefault()
    const { id, name, role, off, username, password } = f
    if (last || !(await saveUser({ id, name, role, areas: all ? null : f.areas, off, ...(!LOCAL && { username, ...(password && { password }) }) }))) return
    toast('Pengguna disimpan'); onClose()
  }
  return <Modal title={u.id ? 'Ubah pengguna' : 'Tambah pengguna'} onClose={onClose}><form onSubmit={save}><Input label="Nama" value={f.name} onChange={up('name')} required />
    {!LOCAL && <><Input label="Nama masuk" value={f.username} onChange={up('username')} required minLength={3} autoComplete="off" autoCapitalize="none" hint="Huruf kecil, angka, titik, atau garis" /><Input label={u.id ? 'Kata sandi baru (kosongkan kalau tidak diganti)' : 'Kata sandi awal'} type="password" value={f.password} onChange={up('password')} required={!u.id} minLength={8} autoComplete="new-password" hint="Minimal 8 huruf. Pengguna wajib menggantinya saat masuk." /></>}
    <Select label="Peran" value={f.role} onChange={up('role')} options={ROLES} />
    <Select label="Akses area" value={all ? 'semua' : 'pilih'} disabled={f.role === 'Admin'} onChange={(v) => up('areas')(v === 'semua' ? null : [])} options={[['semua', 'Semua area'], ['pilih', 'Area tertentu']]} />
    {!all && <><Checks label="Area" list={s.areas.map((a) => [a.id, a.name])} value={f.areas} onChange={up('areas')} empty="Tambah area dulu di tab Area dan job." />{!f.areas.length && <p className="muted">Tanpa area, pengguna ini belum melihat job apa pun.</p>}</>}
    {u.id && <Select label="Status" value={f.off ? 'off' : 'on'} onChange={(v) => up('off')(v === 'off')} options={[['on', 'Aktif'], ['off', 'Nonaktif, tidak bisa masuk']]} />}{last && <p className="err" role="alert">Harus ada minimal satu Admin yang aktif.</p>}<button className="btn b-main">Simpan</button></form></Modal>
}
