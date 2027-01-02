// Data untuk layar. Versi biasa membaca dari server. Versi pratinjau (mode pages) menjalankan inti yang sama di browser.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { seed, localSeed } from './data.js'
import { createCore, compare, queueOf, openNg, findCycle } from './core.js'
import { scope } from './logic.js'
import { toast } from './nav.js'

export { queueOf, openNg, findCycle }
export const LOCAL = import.meta.env.MODE === 'pages'
const KEY = 'qualitycheckai.v3', MODE = 'qualitycheckai.mode', REAL = 'data'
/** Versi tanpa server punya dua mode: dipakai sungguhan dengan kamera perangkat ini, atau melihat data contoh. */
const sample = LOCAL && (() => { try { return localStorage.getItem(MODE) === 'contoh' } catch { return false } })()
export function switchMode(toSample) { try { localStorage.setItem(MODE, toSample ? 'contoh' : 'nyata') } catch { /* tanpa simpan */ } location.hash = ''; location.reload() }
const LISTS = ['jobs', 'cameras', 'masters', 'cycles', 'operators', 'users', 'notifs', 'marks', 'versions']
const idOf = (x) => x.id ?? x.jobId

let state = null // null berarti belum masuk atau belum tersambung
let session = { ready: sample, user: null, online: true, demo: sample }
let skew = 0
const mem = {}
export const live = {}
const subs = new Set()
const emit = () => subs.forEach((f) => f())
const sub = (f) => (subs.add(f), () => subs.delete(f))
const setSession = (p) => { session = { ...session, ...p }; emit() }
export const useStore = () => useSyncExternalStore(sub, () => state)
export const useSession = () => useSyncExternalStore(sub, () => session)
/** Jam server, supaya waktu langkah sama di semua layar. */
export const now = () => Date.now() + skew
export function useTick(ms = 200) {
  const [, n] = useState(0)
  useEffect(() => {
    const t = setInterval(() => n((x) => x + 1), ms)
    return () => clearInterval(t)
  }, [ms])
}
export const jobOf = (id) => state.jobs.find((j) => j.id === id)
export const opOf = (id) => state.operators.find((o) => o.id === id)
export const me = (s = state) => s?.users.find((u) => u.id === s.userId)

/* ---------- Server ---------- */
async function api(method, path, body) {
  let r
  try {
    r = await fetch('/api/' + path, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  } catch { throw new Error('Server tidak bisa dihubungi.') }
  const d = await r.json().catch(() => ({}))
  if (r.ok) return d
  if (r.status === 401 && path !== 'login') leave()
  throw Object.assign(new Error(d.error || 'Server bermasalah. Coba lagi.'), { code: r.status })
}
let es, retry
function leave() {
  es?.close(); clearTimeout(retry); es = null; state = null
  for (const k in live) delete live[k]
  setSession({ ready: true, user: null })
}
function merge(d) {
  const next = { ...state }
  for (const [k, v] of Object.entries(d)) {
    if (!LISTS.includes(k)) { next[k] = v; continue }
    const ch = new Map(v.map((x) => [idOf(x), x]))
    const kept = state[k].map((x) => { const y = ch.get(idOf(x)); if (y) ch.delete(idOf(x)); return y || x })
    next[k] = k === 'notifs' ? [...ch.values(), ...kept].slice(0, 200) : [...kept, ...ch.values()]
  }
  state = next
}
function connect() {
  es?.close()
  es = new EventSource('/api/stream')
  es.addEventListener('full', (e) => {
    const d = JSON.parse(e.data)
    skew = d.now - Date.now()
    state = { ...d.state, userId: d.userId }
    for (const k in live) delete live[k]
    Object.assign(live, d.live)
    setSession({ online: true, demo: d.demo })
  })
  es.addEventListener('patch', (e) => { if (state) { merge(JSON.parse(e.data)); emit() } })
  es.addEventListener('live', (e) => { const { jobId, L } = JSON.parse(e.data); if (L) live[jobId] = L; else delete live[jobId]; emit() })
  es.onerror = () => {
    es?.close()
    setSession({ online: false })
    clearTimeout(retry)
    // sambung ulang, sekaligus memeriksa apakah sesi masih berlaku
    retry = setTimeout(() => enter().catch(() => es?.onerror?.()), 2000)
  }
}
async function enter() {
  const user = await api('GET', 'me')
  setSession({ ready: true, user, demo: user.demo })
  if (!user.mustChange) connect()
}

/* ---------- Pratinjau tanpa server ---------- */
let core
/** Layar hanya memegang data di area pengguna yang masuk. */
const show = (userId = state?.userId) => { const all = core.get(); state = { ...scope(all.users.find((u) => u.id === userId), all), userId } }
const keepSample = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...core.get(), userId: state.userId })) } catch { /* tetap jalan tanpa simpan */ } }
let saveAt = null, warned = false
/** Data sungguhan disimpan di IndexedDB, karena localStorage terlalu kecil untuk riwayat panjang. */
const keepReal = () => { if (saveAt) return; saveAt = setTimeout(async () => { saveAt = null; if (!(await putFile(REAL, { ...core.get(), userId: state.userId })) && !warned) { warned = true; toast('Data tidak bisa disimpan di browser ini. Jangan pakai mode penyamaran.') } }, 300) }
const keepLocal = () => (sample ? keepSample() : keepReal())
const start = (s) => {
  core = createCore(s?.v === 1 ? s : sample ? seed() : localSeed(), {
    simulate: sample,
    onChange: () => { show(); keepLocal(); emit() },
    onLive: (jobId, L) => { if (L) live[jobId] = L; else delete live[jobId]; if (!sample) emit() },
  })
  show(s?.userId || null)
  setInterval(() => { if (me() || !sample) core.advance() }, sample ? 100 : 2000)
  setInterval(() => { if (me()) core.checkReminders() }, 5000)
}
if (sample) { let s; try { s = JSON.parse(localStorage.getItem(KEY)) } catch { /* penyimpanan tidak tersedia */ } start(s) } else if (LOCAL) getFile(REAL).then((s) => {
  // kamera selalu mati sampai dinyalakan di perangkat ini
  start(s && { ...s, cameras: s.cameras.map((c) => ({ ...c, on: false })) })
  navigator.storage?.persist?.().catch(() => {})
  setSession({ ready: true })
}) ; else enter().catch(() => setSession({ ready: true }))

export const login = async (username, password) => { await api('POST', 'login', { username, password }); await enter() }
export const loginLocal = (id) => { show(id); keepLocal(); emit() }
export async function logout() {
  if (LOCAL) return loginLocal(null)
  await api('POST', 'logout', {}).catch(() => {})
  leave()
}
export const changePassword = async (old, next) => { await api('POST', 'password', { old, next }); if (session.user.mustChange) await enter() }

/* ---------- Tindakan ---------- */
/** Menjalankan tindakan. Kalau gagal, alasannya ditampilkan dan hasilnya false. */
async function act(action, args) {
  try {
    if (LOCAL) return core.act(me(), action, args) ?? true
    return (await api('POST', 'do', { action, args })).value ?? true
  } catch (e) { toast(e.message); return false }
}
export const decide = (cycleId, i, res, note) => act('decide', { cycleId, i, res, note })
export const closeNg = (cycleId, i, cause, action) => act('closeNg', { cycleId, i, cause, action })
export const selectModel = (jobId, model) => act('selectModel', { jobId, model })
export const newMaster = (jobId, model, dur) => act('newMaster', { jobId, model, dur })
export function saveSeg(id, k, patch) {
  // langsung terlihat di layar, lalu dikirim
  if (!LOCAL) { state = { ...state, masters: state.masters.map((m) => (m.id === id ? { ...m, segs: m.segs.map((g, n) => (n === k ? { ...g, ...patch } : g)) } : m)) }; emit() }
  segQueue = segQueue.then(() => act('saveSeg', { id, k, patch }))
  return segQueue
}
let segQueue = Promise.resolve()
export function saveBoxes(id, t, boxes) {
  const key = `${id}@${t}`
  if (!LOCAL) { const m = { id: key, masterId: id, t, boxes, by: me().name, at: now() }; state = { ...state, marks: state.marks.some((x) => x.id === key) ? state.marks.map((x) => (x.id === key ? m : x)) : [...state.marks, m] }; emit() }
  segQueue = segQueue.then(() => act('saveBoxes', { id, t, boxes }))
  return segQueue
}
export const addLabel = (name) => act('addLabel', { name })
export const renameLabel = (id, name) => act('renameLabel', { id, name })
export const removeLabel = async (id) => { await segQueue; return act('removeLabel', { id }) }
export const sendMaster = async (id) => { await segQueue; return act('sendMaster', { id }) }
export const approve = (id) => act('approve', { id })
export const giveBack = (id, note) => act('giveBack', { id, note })
export const saveSteps = (jobId, model, steps) => act('saveSteps', { jobId, model, steps })
export const importSteps = (p) => act('importSteps', p)
export const useVersion = (id) => act('useVersion', { id })
export const setTakt = (plantId, takt) => act('setTakt', { plantId, takt })
export const skipUnit = (jobId, unitId) => act('skipUnit', { jobId, unitId })
export const newClip = (p) => act('newClip', p)
export async function removeClip(id) { await segQueue; const r = await act('removeClip', { id }); if (r && LOCAL) dropFile(id); return r }
export const saveMap = (p) => act('saveMap', p)
export const saveArea = (p) => act('saveArea', p)
export const removeArea = (id) => act('removeArea', { id })
/** Model AI yang dipakai kamera sebuah job. null berarti model bawaan. */
export const detectorOf = (s, jobId) => s.detectors.find((d) => d.id === s.cameras.find((c) => c.jobId === jobId)?.aiId) || null
export const setCamera = (id, p) => act('setCamera', { id, ...p })
export const demoSwap = (jobId) => act('demoSwap', { jobId })
export const saveUser = (u) => act('saveUser', u)
export const saveRules = (r) => act('saveRules', r)
export const setOperator = (p) => act('setOperator', p)
export const stopCycle = (jobId, judge) => act('stopCycle', { jobId, judge })
export const setTrial = (jobId, model, used) => act('setTrial', { jobId, model, used })
export const readNotifs = (id) => act('readNotifs', { id })
export async function resetData() {
  if (LOCAL) { const s = sample ? seed() : localSeed(); for (const k in live) delete live[k]; core.reset(s); show(); keepLocal(); emit(); return true }
  try { await api('POST', 'reset', {}); return true } catch (e) { toast(e.message); return false }
}

/** Riwayat lengkap ada di server. Layar hanya memegang siklus terbaru. */
export function useCycles({ job = '', op = '', from = 0, to = 0 }) {
  const s = useStore(), [list, setList] = useState(null), [n, setN] = useState(0)
  useEffect(() => { if (LOCAL) return; const t = setInterval(() => setN((x) => x + 1), 15000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (LOCAL) return
    let on = true
    api('GET', `cycles?${new URLSearchParams({ job, op, from, ...(to && { to }) })}`).then((x) => on && setList(x)).catch((e) => on && toast(e.message))
    return () => { on = false }
  }, [job, op, from, to, n])
  const fit = (c) => (!job || c.jobId === job) && (!op || c.operatorId === op) && c.end >= from && (!to || c.end < to)
  if (LOCAL) return s.cycles.filter(fit).sort((a, b) => b.end - a.end)
  // siklus di layar lebih baru daripada hasil ambil terakhir, misalnya sesudah GL memutuskan
  const mine = new Map(s.cycles.filter(fit).map((c) => [c.id, c]))
  for (const c of list || []) if (!mine.has(c.id)) mine.set(c.id, c)
  return [...mine.values()].sort((a, b) => b.end - a.end)
}
export function useCycle(id) {
  const s = useStore(), here = findCycle(s, id), [far, setFar] = useState(null)
  useEffect(() => { if (LOCAL || here) return; api('GET', `cycle?${new URLSearchParams({ id })}`).then(setFar).catch(() => setFar(false)) }, [id, !here])
  return here || (LOCAL ? false : far?.id === id || far === false ? far : null)
}
export function useCompare() {
  const s = useStore(), [r, setR] = useState([])
  useEffect(() => { if (!LOCAL) api('GET', 'compare').then(setR).catch((e) => toast(e.message)) }, [s.masters])
  return LOCAL ? compare(s.masters, s.cycles) : r
}

/* ---------- Rekaman video ---------- */
function idb() { return new Promise((ok, no) => {
  const r = indexedDB.open('qualitycheckai', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('video')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
}) }
async function putFile(id, v) {
  try { const d = await idb(), t = d.transaction('video', 'readwrite'); t.objectStore('video').put(v, id); return await new Promise((ok) => { t.oncomplete = () => ok(true); t.onerror = t.onabort = () => ok(false) }) } catch { return false }
}
async function getFile(id) {
  try { const d = await idb(); return await new Promise((ok) => { const r = d.transaction('video').objectStore('video').get(id); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null) }) } catch { return null }
}
export async function putVideo(id, blob) {
  if (!LOCAL) {
    const r = await fetch('/api/video/' + id, { method: 'PUT', headers: { 'content-type': blob.type }, body: blob }).catch(() => null)
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.error || 'Video gagal dikirim ke server.'); return false }
    return true
  }
  mem[id] = blob
  await putFile(id, blob)
  return true
}
async function dropFile(id) {
  delete mem[id]
  try { const d = await idb(); d.transaction('video', 'readwrite').objectStore('video').delete(id) } catch { /* tidak tersimpan */ }
}
const fileKey = (id) => (id === 'lama' ? 'model' : 'model-' + id)
/** Model YOLOX hasil latihan. info: { name, names }. */
export async function putModel(file, info) {
  if (LOCAL) { await putVideo(fileKey(core.addDetector({ ...info, by: me().name })), file); return true }
  const r = await fetch('/api/model', { method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-model': encodeURIComponent(JSON.stringify(info)) }, body: file }).catch(() => null)
  if (!r?.ok) { toast((await r?.json().catch(() => null))?.error || 'Model gagal dikirim ke server.'); return false }
  return true
}
export async function removeModel(id) { const r = await act('removeDetector', { id }); if (r && LOCAL) dropFile(fileKey(id)); return r }
export async function getModel(id) {
  if (LOCAL) return getVideo(fileKey(id))
  const r = await fetch('/api/model/' + id).catch(() => null)
  return r?.ok ? r.blob() : null
}
export async function getVideo(id) {
  if (!LOCAL) {
    if (!state.masters.find((m) => m.id === id)?.video) return null
    const r = await fetch('/api/video/' + id).catch(() => null)
    return r?.ok ? r.blob() : null
  }
  return mem[id] || getFile(id)
}

/* ---------- Kamera perangkat ---------- */
export const peek = () => state
/** Ada langkah di master aktif yang menunggu objek terlihat. */
export const objectsFor = (s, jobId) => s.masters.some((m) => m.jobId === jobId && m.status === 'approved' && m.segs.some((g) => g.when === 'objek'))
const station = Math.random().toString(36).slice(2)
/** Mengirim titik tangan. Hasil: { idle?, bad?, stop? }. stop berarti perangkat ini harus berhenti. */
export async function sendFrames(id, frames) {
  if (!LOCAL) { try { return await api('POST', 'frames', { id, station, frames }) } catch (e) { if (e.code && e.code < 500) return { stop: e.message }; throw e } }
  const jobId = core.get().cameras.find((c) => c.id === id)?.jobId, out = { bad: [] }
  if (!jobId) return { idle: 'Kamera belum dipasangkan ke job' }
  for (const f of frames) { const r = core.ingest({ type: 'frame', jobId, ...f }); out.idle = r.idle; if (r.bad) out.bad.push(...r.bad) }
  return out
}
export async function cameraOn(id, on) { if (LOCAL) core?.setOn(id, on); else if (!on) await api('POST', 'frames', { id, station, off: true }).catch(() => {}) }
export const cameraShift = (id, moved) => (LOCAL ? core.setShift(id, moved) : api('POST', 'frames', { id, station, moved }).catch(() => {}))
let sending = 0
/** Gambar untuk layar lain yang sedang memantau. */
export function sendPicture(id, blob, pose) {
  if (LOCAL || Date.now() - sending < 350) return
  sending = Date.now()
  fetch(`/api/picture/${id}?station=${station}`, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-pose': JSON.stringify(pose || null) }, body: blob }).catch(() => {})
}
export async function getPicture(id) {
  const r = await fetch('/api/picture/' + id).catch(() => null)
  return r?.status === 200 ? { blob: await r.blob(), pose: JSON.parse(r.headers.get('x-pose') || 'null') } : null
}
const KLIP = 'qualitycheckai.klip', clipKey = (c, i) => `klip-${c}-${i}`
export async function putClip(cycleId, i, blob) {
  const k = clipKey(cycleId, i)
  if (!LOCAL) { await fetch(`/api/clip/${cycleId}/${i}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: blob }).catch(() => {}); window.dispatchEvent(new Event('klip')); return }
  await putFile(k, blob)
  // hanya klip terbaru yang disimpan di browser
  try { const l = [...(JSON.parse(localStorage.getItem(KLIP)) || []).filter((x) => x !== k), k]; for (const x of l.splice(0, Math.max(0, l.length - 200))) dropFile(x); localStorage.setItem(KLIP, JSON.stringify(l)) } catch { /* tanpa batas */ }
  window.dispatchEvent(new Event('klip'))
}
export async function getClip(cycleId, i) {
  if (LOCAL) return getFile(clipKey(cycleId, i))
  const r = await fetch(`/api/clip/${cycleId}/${i}`).catch(() => null)
  return r?.status === 200 ? r.blob() : null
}
export async function putRef(id, blob) {
  if (LOCAL) { if (!(await putFile('acuan-' + id, blob))) { toast('Foto acuan tidak bisa disimpan di browser ini.'); return false } } else {
    const r = await fetch('/api/ref/' + id, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: blob }).catch(() => null)
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.error || 'Foto acuan gagal dikirim.'); return false }
  }
  return act('setCamera', { id, ref: true })
}
export async function getRef(id) {
  if (LOCAL) return getFile('acuan-' + id)
  const r = await fetch('/api/ref/' + id).catch(() => null)
  return r?.status === 200 ? r.blob() : null
}
