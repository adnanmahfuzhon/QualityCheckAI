// Kamera di perangkat ini (laptop, tablet, atau webcam). Membuka gambar, mengenali tangan operator, dan mengirim titiknya ke penilaian.
// Tetap berjalan walaupun pengguna membuka menu lain.
import { useSyncExternalStore } from 'react'
import { openPose } from './pose/index.js'
import { pickPerson, shiftOf } from './pose/geometry.js'
import { detect } from './yolo/index.js'
import { pack } from './clip.js'
import { sendFrames, cameraOn, cameraShift, sendPicture, putClip, getRef, getModel, objectsFor, detectorOf, now, peek } from './store.js'

const KEY = 'qualitycheckai.kamera', KEEP = 90000, SIZE = [640, 360]
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } }
const write = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY) } catch { /* tanpa simpan */ } }

const OFF = { status: 'off', id: null, stream: null, pose: null, fps: 0, error: '', model: '', tall: false, devices: [] }
let cam = { ...OFF }, run = null
const subs = new Set()
const put = (p) => { cam = { ...cam, ...p }; subs.forEach((f) => f()) }
export const useCam = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => cam)
export const camNow = () => cam
export const saved = read

const WHY = { NotAllowedError: 'Izin kamera ditolak. Klik ikon kamera di samping alamat web, pilih Izinkan, lalu coba lagi.', NotFoundError: 'Tidak ada kamera di perangkat ini.', NotReadableError: 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.', OverconstrainedError: 'Kamera yang dipilih tidak ditemukan. Pilih kamera lain.' }
async function openStream(pick) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Browser hanya membuka kamera di alamat https atau localhost.')
  const size = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
  const from = /^(environment|user)$/.test(pick) ? { facingMode: { ideal: pick } } : pick ? { deviceId: { exact: pick } } : { facingMode: { ideal: 'environment' } }
  try { return await navigator.mediaDevices.getUserMedia({ video: { ...size, ...from }, audio: false }) } catch (e) { throw new Error(WHY[e.name] || 'Kamera tidak bisa dibuka.') }
}
export async function listCameras() {
  const l = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) || []
  put({ devices: l.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d, i) => ({ id: d.deviceId, name: d.label || `Kamera ${i + 1}` })) })
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
const grey = (src) => { const w = 160, h = 90, c = canvas(w, h).getContext('2d', { willReadFrequently: true }); c.drawImage(src, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; return [g, w, h] }
/** Gambar kamera saat ini, untuk foto acuan. */
export const photo = async () => { const v = run?.video; if (!v?.videoWidth) return null; const c = canvas(1280, 720); c.getContext('2d').drawImage(v, 0, 0, 1280, 720); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88)) }
const thin = (p) => p && { l: p.left && r3(p.left), r: p.right && r3(p.right), b: [11, 12, 13, 14, 15, 16, 23, 24].map((i) => { const q = p.points[i]; return q && (q.visibility ?? 1) >= 0.5 ? [+q.x.toFixed(3), +q.y.toFixed(3)] : null }) }
const r3 = (p) => [+p.x.toFixed(3), +p.y.toFixed(3)]

/** id: kamera di aplikasi. pick: deviceId, 'environment' (belakang), atau 'user' (depan). */
export async function startCam(id, pick = read()?.pick || '') {
  await stopCam(true)
  const me = (run = { id, pick, dead: false, ring: [], out: [], clips: [] })
  put({ ...OFF, devices: cam.devices, status: 'opening', id })
  try {
    me.stream = await openStream(pick)
    if (me.dead) return me.stream.getTracks().forEach((t) => t.stop())
    const track = me.stream.getVideoTracks()[0]
    track.onended = () => { if (run === me) fail(me, 'Kamera terputus. Periksa kamera, lalu nyalakan lagi.') }
    const v = (me.video = document.createElement('video'))
    v.muted = true; v.playsInline = true; v.srcObject = me.stream
    await v.play()
    put({ stream: me.stream, pick: pick || track.getSettings().deviceId || '', tall: v.videoHeight > v.videoWidth })
    listCameras()
    me.ai = await openPose('full')
    if (me.dead) return me.ai.close()
    put({ status: 'on', model: me.ai.size })
    write({ id, pick })
    lock(me)
    cameraOn(id, true)
    me.small = canvas(...SIZE)
    loop(me)
  } catch (e) { if (run === me) fail(me, e.message) }
}
function close(me) {
  me.dead = true
  clearTimeout(me.timer)
  me.stream?.getTracks().forEach((t) => { t.onended = null; t.stop() })
  try { me.ai?.close() } catch { /* sudah tertutup */ }
  me.lock?.release?.().catch(() => {})
}
function fail(me, error) { close(me); run = null; put({ ...OFF, devices: cam.devices, status: 'error', id: me.id, error }); cameraOn(me.id, false) }
export async function stopCam(keep) {
  const me = run
  if (!me) return
  close(me); run = null
  if (!keep) write(null)
  put({ ...OFF, devices: cam.devices })
  await cameraOn(me.id, false)
}
/** Menyalakan lagi sesudah halaman dimuat ulang, kalau perangkat ini memang dipakai sebagai kamera. */
export const resumeCam = () => { const k = read(); if (k?.id && !run && peek().cameras.some((c) => c.id === k.id)) startCam(k.id, k.pick) }
async function lock(me) { try { me.lock = await navigator.wakeLock?.request('screen') } catch { /* layar tetap bisa mati sendiri */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && run && !run.dead) lock(run) })

async function loop(me) {
  if (me.dead) return
  const t0 = performance.now(), v = me.video
  try {
    if (v.readyState >= 2 && v.currentTime !== me.at) {
      me.at = v.currentTime
      const at = Math.round(now()), p = pickPerson(me.ai.find(v, t0), me.last), ms = performance.now() - t0
      if (p) { me.last = { x: p.x, y: p.y }; me.lastAt = t0 } else if (t0 - me.lastAt > 3000) me.last = null
      me.ms = me.ms ? me.ms * 0.9 + ms * 0.1 : ms
      me.fps = me.prev ? (me.fps ? me.fps * 0.9 + (100 / (t0 - me.prev)) : 1000 / (t0 - me.prev)) : 0
      me.prev = t0
      me.seen = (me.seen || 0) + 1
      const pose = thin(p)
      put({ pose, fps: me.fps, warm: me.seen > 15, tall: v.videoHeight > v.videoWidth })
      objects(me)
      const f = { at, left: p?.left || null, right: p?.right || null, objects: me.obj && t0 - me.obj.at < 2000 ? me.obj.list : [] }
      me.out.push(f)
      send(me)
      if (t0 - (me.snap || 0) > 160) { me.snap = t0; keep(me, at, pose) }
      if (t0 - (me.look || 0) > 15000) { me.look = t0; moved(me) }
      // perangkat lambat: pindah ke model ringan
      if (me.seen >= 25 && me.ms > 110 && (me.ai.size === 'full' || me.ai.gpu)) {
        const old = me.ai, gpu = old.gpu && old.size === 'full' && me.ms < 250
        me.ai = await openPose('lite', 'VIDEO', gpu); old.close()
        if (me.dead) return me.ai.close()
        me.ms = 0; me.seen = 0; me.prev = 0; put({ model: 'lite' })
      }
    }
  } catch (e) { console.error(e); me.bad = (me.bad || 0) + 1; if (me.bad > 20) return fail(me, 'AI berhenti. Nyalakan kamera lagi.') }
  const used = performance.now() - t0
  me.timer = setTimeout(() => loop(me), Math.max(15, 85 - used, used * 0.4))
}
/** Pengiriman berurutan. Kalau server lambat, gambar dikumpulkan dulu. */
async function send(me) {
  if (me.busy) return
  me.busy = true
  while (me.out.length && !me.dead) {
    const l = me.out.splice(0, 100)
    try {
      const r = await sendFrames(me.id, l)
      if (r.stop) { me.busy = false; return fail(me, r.stop) }
      put({ idle: r.idle || '', lost: false })
      if (r.bad?.length) me.clips.push(...r.bad)
    } catch { me.out = [...l, ...me.out].slice(-300); put({ lost: true }); await new Promise((ok) => setTimeout(ok, 1000)) }
  }
  me.busy = false
}
function keep(me, at, pose) {
  const c = me.small
  c.getContext('2d').drawImage(me.video, 0, 0, ...SIZE)
  c.toBlob((blob) => {
    if (!blob || me.dead) return
    me.ring.push({ at, blob, pose })
    while (me.ring[0].at < at - KEEP) me.ring.shift()
    sendPicture(me.id, blob, pose)
    const ready = me.clips.filter((x) => x.to <= at)
    me.clips = me.clips.filter((x) => x.to > at)
    for (const x of ready) { const l = me.ring.filter((y) => y.at >= x.from && y.at <= x.to); if (l.length) putClip(x.cycleId, x.i, pack(l)) }
  }, 'image/jpeg', 0.7)
}
/** YOLO hanya dijalankan kalau ada langkah yang menunggu objek. */
async function objects(me) {
  const s = peek(), job = s?.cameras.find((c) => c.id === me.id)?.jobId
  if (me.yolo || !job || !objectsFor(s, job) || performance.now() - (me.obj?.at || 0) < 600) return
  me.yolo = true
  try { const r = await detect(me.video, detectorOf(s, job), getModel); me.obj = { at: performance.now(), list: r.boxes.map(({ label, x, y, w, h }) => ({ label, x, y, w, h })) } } catch (e) { me.obj = { at: performance.now() + 10000, list: [] }; console.error(e) }
  me.yolo = false
}
async function moved(me) {
  const c = peek()?.cameras.find((x) => x.id === me.id)
  if (!c?.ref) return
  if (me.refAt !== c.ref.at) { me.refAt = c.ref.at; me.off = 0; const b = await getRef(me.id); me.ref = b && grey(await createImageBitmap(b))[0] }
  if (!me.ref || me.dead) return
  const [g, w, h] = grey(me.video), r = shiftOf(me.ref, g, w, h)
  if (!r) return
  me.off = r.sure && r.move >= 0.015 ? (me.off || 0) + 1 : 0
  if (me.off >= 3) cameraShift(me.id, true); else if (!me.off && c.moved) cameraShift(me.id, false)
}
