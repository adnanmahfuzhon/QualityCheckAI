import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { useStore, jobOf, scan } from '../store.js'
import { Page, Card, Btn, Status, Select, Input } from '../ui.jsx'
import { go } from '../nav.js'

/** Layar tablet di area kerja. Operator memindai kartu QR saat mulai dan selesai bekerja. */
export function Scan({ jobId }) {
  const s = useStore()
  const id = jobOf(jobId) ? jobId : 'panoramic', job = jobOf(id)
  const [on, setOn] = useState(false), [err, setErr] = useState(''), [last, setLast] = useState(null), [nik, setNik] = useState('')
  const vid = useRef(), busy = useRef(false), seen = useRef({ code: '', at: 0 })
  const work = s.operators.find((o) => o.on && o.jobId === id)
  const read = async (code) => {
    if (busy.current) return
    busy.current = true
    const r = await scan({ code, jobId: id })
    setLast(r ? { ...r, ok: true } : { ok: false })
    busy.current = false
    return r
  }
  const readRef = useRef()
  useEffect(() => { readRef.current = read })
  useEffect(() => {
    if (!on) return
    let stream, raf, stop = false, prev = 0
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true })
    const tick = (t) => {
      if (stop) return
      raf = requestAnimationFrame(tick)
      const v = vid.current
      if (t - prev < 150 || !v?.videoWidth) return
      prev = t
      const k = Math.min(1, 640 / v.videoWidth)
      cv.width = v.videoWidth * k; cv.height = v.videoHeight * k
      cx.drawImage(v, 0, 0, cv.width, cv.height)
      const q = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' })
      if (!q?.data) return
      // kartu yang sama baru dibaca lagi setelah 5 detik tidak terlihat, supaya tidak langsung tercatat selesai
      const again = q.data === seen.current.code && t - seen.current.at < 5000
      seen.current = { code: q.data, at: t }
      if (!again) readRef.current(q.data)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user', width: 1280 }, audio: false }).then((x) => {
      if (stop) return x.getTracks().forEach((y) => y.stop())
      stream = x; vid.current.srcObject = x; vid.current.play().catch(() => {}); raf = requestAnimationFrame(tick)
    }).catch(() => { setErr('Kamera tidak bisa dibuka. Izinkan akses kamera, atau ketik nomor induk.'); setOn(false) }) ?? (setErr('Kamera hanya bisa dipakai lewat alamat https atau localhost. Ketik nomor induk dulu.'), setOn(false))
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((y) => y.stop()) }
  }, [on])
  return (
    <Page icon="qr" title="Scan QR operator" sub="Scan saat mulai bekerja, lalu scan lagi saat selesai" right={<Select label="Job" value={id} onChange={(v) => { setLast(null); go('/pindai/' + v) }} options={s.jobs.map((j) => [j.id, j.name])} />}>
      <div className="gw"><div className="cam round scan">{on ? <video ref={vid} muted playsInline aria-label="Gambar kamera scan" /> : <div className="off"><b>Kamera scan belum menyala</b><Btn kind="main" icon="qr" onClick={() => { setErr(''); setOn(true) }}>Nyalakan kamera</Btn></div>}{on && <span className="frame" />}</div>
        <div className="gap">
          <Card className={last?.ok ? 'good' : last ? 'bad' : ''}><div className="pad" aria-live="assertive">{last?.ok ? <><Status k="ok">{last.on ? 'Mulai bekerja' : 'Selesai bekerja'}</Status><p className="big">{last.name}</p><p className="muted">{last.on ? 'Berlaku mulai siklus berikutnya.' : 'Terima kasih.'}</p></> : last ? <><Status k="ng">Belum tercatat</Status><p className="muted">Periksa kartu dan job yang dipilih, lalu scan lagi.</p></> : <><h2>Arahkan kartu QR ke kamera</h2><p className="muted">Nama operator muncul di sini setelah kartu terbaca.</p></>}</div></Card>
          <Card title={job.name}><div className="pad" style={{ paddingTop: 0 }}><Status k={work ? 'run' : 'off'}>{work ? `${work.name} sedang bekerja` : 'Belum ada operator'}</Status></div></Card>
          <Card title="Kartu tidak terbaca"><div className="pad" style={{ paddingTop: 0 }}><form className="gap" onSubmit={async (e) => { e.preventDefault(); if (await read(nik)) setNik('') }}><Input label="Nomor induk" value={nik} onChange={setNik} required inputMode="numeric" autoComplete="off" /><div><button className="btn b-second" disabled={!nik.trim()}>Catat</button></div></form></div></Card>
          {err && <p className="err" role="alert">{err}</p>}</div></div>
    </Page>
  )
}
