// Gambar kamera asli: dari perangkat ini, atau dari perangkat lain lewat server.
import { useEffect, useRef, useState } from 'react'
import { useStore, useSession, useTick, LOCAL, getPicture, getClip, getRef, putRef, saveMap, me } from './store.js'
import { useCam, startCam, stopCam, listCameras, photo, saved } from './camera.js'
import { unpack } from './clip.js'
import { inArea, can, dtk } from './logic.js'
import { Page, Card, Btn, Status, Select, Camera, Bar, tgl, jam } from './ui.jsx'
import { go, toast } from './nav.js'

const Stream = ({ stream }) => { const r = useRef(); useEffect(() => { if (r.current.srcObject !== stream) r.current.srcObject = stream }, [stream]); return <video ref={r} autoPlay muted playsInline /> }

/** Gambar dan titik tubuh terbaru satu kamera. el null berarti tidak ada gambar. */
export function useFeed(id, on = true) {
  const cam = useCam(), mine = !!id && cam.id === id && !!cam.stream, [far, setFar] = useState(null)
  useEffect(() => {
    if (LOCAL || mine || !id || !on) return setFar(null)
    let live = true, t, url
    const f = async () => {
      const r = document.hidden ? null : await getPicture(id).catch(() => null)
      if (!live) return
      if (r) { const u = URL.createObjectURL(r.blob); setFar({ url: u, pose: r.pose }); if (url) URL.revokeObjectURL(url); url = u } else if (!document.hidden) setFar(null)
      t = setTimeout(f, r ? 300 : 1500)
    }
    f()
    return () => { live = false; clearTimeout(t); if (url) URL.revokeObjectURL(url) }
  }, [id, mine, on])
  if (mine) return { mine, el: <Stream stream={cam.stream} />, pose: cam.pose }
  return { mine, el: far && <img src={far.url} alt="" />, pose: far?.pose || null }
}
/** Warna tangan: hijau di dalam area kerja, putih di luar. */
export const handsIn = (pose, area, margin) => Object.fromEntries([['left', pose?.l], ['right', pose?.r]].map(([k, p]) => [k, p && area && inArea({ x: p[0], y: p[1] }, area, margin) ? 'ok' : 'off']))

/** Keadaan kamera di perangkat ini, dalam kalimat. */
export function CamNote({ id }) {
  const c = useCam()
  if (c.id !== id || c.status === 'off') return null
  const [k, t] = c.status === 'opening' ? ['run', 'Membuka kamera dan menyiapkan AI. Pertama kali bisa sampai satu menit.'] : c.status === 'error' ? ['ng', c.error] : c.tall ? ['cek', 'Putar tablet ke posisi mendatar.'] : c.lost ? ['ng', 'Sambungan ke server putus. Mencoba lagi.'] : c.warm && c.fps < 4 ? ['cek', `AI lambat di perangkat ini, ${dtk(c.fps)} gambar per detik. Tutup aplikasi lain.`] : !c.pose ? ['cek', 'AI aktif. Operator belum terlihat.'] : ['ok', `AI aktif${c.warm ? `, ${Math.round(c.fps)} gambar per detik` : ''}. ${c.pose.l && c.pose.r ? 'Kedua tangan terlihat.' : c.pose.l ? 'Tangan kanan tidak terlihat.' : c.pose.r ? 'Tangan kiri tidak terlihat.' : 'Tangan tidak terlihat.'}`]
  return <div role="status"><Status k={k}>{t}</Status></div>
}
export const TurnOn = ({ id, kind = 'main' }) => { const c = useCam(), busy = c.status === 'opening'; return <Btn kind={kind} disabled={busy} onClick={() => startCam(id)}>{busy ? 'Membuka kamera...' : 'Nyalakan kamera'}</Btn> }

/** Klip asli satu langkah yang NG atau perlu dicek. */
export function RealClip({ c, st, i, area }) {
  const [f, setF] = useState(undefined), [at, setAt] = useState(0), [play, setPlay] = useState(true)
  useEffect(() => {
    let live = true, urls = []
    setF(undefined); setAt(0); setPlay(true)
    const load = async () => { const b = await getClip(c.id, i).catch(() => null); if (!live) return; if (!b) return setF(null); const l = await unpack(b); if (!live) return; urls = l.map((x) => URL.createObjectURL(x.blob)); setF(l.map((x, k) => ({ ...x, url: urls[k] }))) }
    load()
    const again = () => { if (!urls.length) load() }
    window.addEventListener('klip', again)
    return () => { live = false; window.removeEventListener('klip', again); urls.forEach((u) => URL.revokeObjectURL(u)) }
  }, [c.id, i])
  const end = f?.at(-1)?.t || 0
  useEffect(() => {
    if (!play || !end) return
    let last = performance.now()
    const t = setInterval(() => { const n = performance.now(), d = n - last; last = n; setAt((x) => { if (x + d >= end) { setPlay(false); return end } return x + d }) }, 80)
    return () => clearInterval(t)
  }, [play, end])
  const cur = f && (f.findLast((x) => x.t <= at) || f[0])
  return <><div className="fit">{cur ? <Camera className="round" src={<img src={cur.url} alt="" />} pose={cur.pose} {...handsIn(cur.pose, area, 5)} area={area} label={`Klip ${st.name}`} /> : <div className="off round"><b>{f === undefined ? 'Membuka klip...' : st.res === 'ok' ? 'Klip hanya disimpan untuk langkah NG dan perlu dicek' : 'Klip tidak tersimpan untuk langkah ini'}</b></div>}</div>
    {cur && <div className="row"><Btn onClick={() => { if (at >= end) setAt(0); setPlay(!play) }}>{play ? 'Jeda' : 'Putar klip'}</Btn><input className="grow" type="range" min="0" max={end} value={at} onChange={(e) => { setPlay(false); setAt(+e.target.value) }} aria-label="Posisi klip" /><span className="muted num">{dtk(at / 1000)} / {dtk(end / 1000)} dtk</span></div>}</>
}

const usePhoto = (c) => { const [u, setU] = useState(null); useEffect(() => { let x, live = true; if (c?.ref) getRef(c.id).then((b) => { if (b && live) { x = URL.createObjectURL(b); setU(x) } }); else setU(null); return () => { live = false; if (x) URL.revokeObjectURL(x) } }, [c?.id, c?.ref?.at]); return u }

/** Pengaturan kamera bawaan laptop, tablet, atau webcam. */
export function DeviceCamera({ c }) {
  const s = useStore(), cam = useCam(), ok = can(me(s), 'atur'), job = s.jobs.find((j) => j.id === c.jobId), here = cam.id === c.id && cam.status === 'on', other = c.on && cam.id !== c.id
  const { el, pose } = useFeed(c.id), ref = usePhoto(c), [over, setOver] = useState(false), [pick, setPick] = useState(saved()?.pick || 'environment'), [busy, setBusy] = useState(false)
  useEffect(() => { listCameras() }, [])
  const use = (v) => { setPick(v); if (cam.id === c.id && cam.status !== 'off') startCam(c.id, v) }
  const snap = async () => { setBusy(true); const b = await photo(); if (!b) toast('Gambar kamera belum siap'); else if (await putRef(c.id, b)) toast('Foto acuan disimpan'); setBusy(false) }
  return <Page icon="pin" title="Posisi kamera" sub={job ? `${c.name}, dipakai untuk job ${job.name}` : `${c.name} belum dipasangkan ke job`} right={<>{s.cameras.length > 1 && <Select label="Kamera" value={c.id} onChange={(v) => go('/posisi/' + v)} options={s.cameras.map((x) => [x.id, x.name])} />}<Btn onClick={() => go('/model/mapping')}>Buka mapping</Btn></>}>
    <div className="gw"><div className="gap">
      <Camera className="round" src={el || undefined} pose={pose} label="Gambar kamera" empty={other ? 'Kamera dipakai di perangkat lain' : cam.status === 'opening' ? 'Membuka kamera...' : 'Kamera belum dinyalakan'}>{over && ref && el && <img className="ghost" src={ref} alt="" />}</Camera>
      <CamNote id={c.id} />
      {c.moved && here && <Card className="warn"><div className="pad"><Status k="cek">Kamera bergeser dari foto acuan</Status><p className="muted">Tampilkan foto acuan di atas gambar, lalu luruskan kamera. Kalau posisi baru memang disengaja, area kerja di master perlu dibuat ulang.</p></div></Card>}</div>
      <Card title="Atur kamera" icon="pin"><div className="pad">
        <ol className="steps atas">
          <li><span className={`no ${here ? 'ok' : ''}`}>1</span><div className="gap"><b>Pilih dan nyalakan kamera</b><Select label="Kamera di perangkat ini" value={cam.devices.some((d) => d.id === pick) || /^(environment|user)$/.test(pick) ? pick : 'environment'} onChange={use} options={[['environment', 'Kamera belakang tablet, atau kamera laptop'], ['user', 'Kamera depan'], ...cam.devices.map((d) => [d.id, d.name])]} />
            <div className="row">{here || (cam.id === c.id && cam.status === 'opening') ? <Btn onClick={() => stopCam()}>Matikan kamera</Btn> : <Btn kind="main" disabled={cam.status === 'opening'} onClick={() => startCam(c.id, pick)}>Nyalakan kamera</Btn>}</div></div></li>
          <li><span className={`no ${c.ref ? 'ok' : ''}`}>2</span><div className="gap"><div><b>Arahkan, lalu simpan foto acuan</b><div className="small muted">Jarak ke operator paling jauh 4 meter. Kepala, badan, dan kedua tangan harus terlihat. Pakai dudukan supaya kamera tidak bergerak.</div></div>
            {c.ref && <p className="small muted">Disimpan {tgl(c.ref.at)} {jam(c.ref.at)} oleh {c.ref.by}</p>}
            <div className="row">{ok && <Btn kind={here && !c.ref ? 'main' : 'second'} disabled={!here || busy || cam.tall} onClick={snap}>{c.ref ? 'Ganti foto acuan' : 'Simpan foto acuan'}</Btn>}{ref && <Btn aria-pressed={over} disabled={!el} onClick={() => setOver(!over)}>{over ? 'Sembunyikan' : 'Tampilkan'} foto acuan</Btn>}</div></div></li>
          <li><span className="no">3</span><div className="gap"><b>Rekam master standar</b><div className="row"><Btn kind={here && c.ref ? 'main' : 'second'} disabled={!here || !c.ref || !job} onClick={() => go(`/rekam/${c.jobId}`)}>Rekam master</Btn></div></div></li></ol>
        <p className="small muted">Biarkan halaman ini terbuka di perangkat kamera. Menu lain boleh dibuka, kamera tetap jalan.{LOCAL ? ' Gambar dan data hanya tersimpan di perangkat ini.' : ''}</p></div></Card></div>
  </Page>
}
/** Belum ada kamera: dibuat dari sini supaya tidak perlu lewat mapping. */
export function FirstCamera() {
  const s = useStore(), free = s.jobs.filter((j) => !s.cameras.some((c) => c.jobId === j.id)), [job, setJob] = useState(free[0]?.id || ''), ok = can(me(s), 'atur')
  return <Page icon="pin" title="Posisi kamera" sub="Pakai kamera bawaan laptop, tablet, atau webcam"><Card><div className="pad" style={{ padding: 28 }}><h2>Siapkan kamera pertama</h2><p className="muted">Buka halaman ini di laptop atau tablet yang akan dipasang di line. Browser akan meminta izin kamera.</p>
    {free.length > 1 && <Select label="Job yang dipantau" value={job} onChange={setJob} options={free.map((j) => [j.id, j.name])} />}
    <div><Btn kind="main" disabled={!ok || !job} onClick={async () => { const id = await saveMap({ name: `Kamera ${free.find((j) => j.id === job).name}`, url: '', jobId: job, aiId: 'bawaan' }); if (id) { go('/posisi/' + id); startCam(id, 'environment') } }}>Pakai kamera perangkat ini</Btn></div></div></Card></Page>
}
