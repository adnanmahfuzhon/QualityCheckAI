import { useEffect, useState, useSyncExternalStore } from 'react'
import { seed, fakeObs } from './data.js'
import { judgeStep, readiness, approveMaster, needsDecision, escalation, finalRes } from './logic.js'

const KEY = 'qualitycheckai.v1'
let state = load()
const subs = new Set()

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY))
    if (s && s.v === 1) return s
  } catch { /* penyimpanan tidak tersedia */ }
  return seed()
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* tetap jalan tanpa simpan */ }
}
export const get = () => state
export function set(fn) {
  state = { ...state, ...fn(state) }
  save()
  subs.forEach((f) => f())
}
export const useStore = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), get)
export function useTick(ms = 200) {
  const [, n] = useState(0)
  useEffect(() => {
    const t = setInterval(() => n((x) => x + 1), ms)
    return () => clearInterval(t)
  }, [ms])
}
export function resetData() {
  const uid = state.userId
  for (const k in live) delete live[k]
  set(() => ({ ...seed(), userId: uid }))
}

export const jobOf = (id) => state.jobs.find((j) => j.id === id)
export const opOf = (id) => state.operators.find((o) => o.id === id)
export const me = (s = state) => s.users.find((u) => u.id === s.userId)
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

function notify(n) {
  return { id: uid('n'), at: Date.now(), read: false, ...n }
}

/* ---------- Siklus live (simulasi) ----------
   Ganti bagian ini dengan data dari server AI saat kamera asli sudah tersambung. */
export const live = {}

function plan() {
  const x = Math.random()
  return x < 0.035 ? 'cek' : x < 0.05 ? 'ng' : x < 0.055 ? 'skip' : 'ok'
}
function beginStep(L, i, at) {
  const g = L.segs[i]
  const kind = plan()
  L.i = i
  L.stepStart = at
  L.pause = 0
  L.stepDur = kind === 'skip' ? 0.2 : +(g.target * (0.82 + Math.random() * 0.22)).toFixed(1)
  L.conf = 86 + Math.floor(Math.random() * 11)
  L.obs = fakeObs(L.stepDur, g.hand, kind)
  if (kind !== 'skip') L.log.unshift({ at, text: `${L.names[i]} dimulai`, tag: 'run' })
}
function startCycle(jobId, model, master, at) {
  const job = jobOf(jobId)
  const no = (state.counter[jobId] || 0) + 1
  set((s) => ({ counter: { ...s.counter, [jobId]: no } }))
  const op = state.operators.find((o) => o.on && o.jobId === jobId)
  const L = { jobId, model, no, id: `${jobId}-${no}`, operatorId: op?.id || null, start: at, segs: master.segs, names: job.steps.map((s) => s.name), steps: [], log: [], masterId: master.id, idle: 0 }
  live[jobId] = L
  beginStep(L, 0, at)
}
function finishStep(L, at) {
  const g = L.segs[L.i]
  const j = judgeStep(L.obs, g.hand, state.rules, g.minSec)
  const s = { name: L.names[L.i], target: g.target, dur: L.stepDur, ...j, at }
  L.steps.push(s)
  L.log.unshift({ at, text: s.res === 'ok' ? `${s.name} selesai` : s.reason, tag: s.res })
  if (s.res !== 'ok') {
    const i = L.i
    set((st) => ({
      notifs: [notify({ kind: s.res, title: `Langkah ${i + 1} siklus ${L.no} ${s.res === 'ng' ? 'dinilai NG' : 'perlu dicek'}`, text: `${jobOf(L.jobId).name}. ${s.reason}`, to: `/keputusan/${L.id}/${i}` }), ...st.notifs].slice(0, 200),
      pending: { ...st.pending, [L.id]: snapshot(L, at) },
    }))
  }
}
const snapshot = (L, at) => {
  const work = L.steps.reduce((a, s) => a + s.dur, 0)
  return { id: L.id, no: L.no, jobId: L.jobId, model: L.model, operatorId: L.operatorId, start: L.start, end: at, work, dur: (at - L.start) / 1000, idle: Math.max(0, (at - L.start) / 1000 - work), steps: L.steps, running: true }
}
export function advance(now = Date.now()) {
  for (const cam of state.cameras) {
    const { jobId } = cam
    const model = state.select[jobId]
    const r = readiness(state, jobId, model)
    let L = live[jobId]
    if (!r.cam?.on) { if (L) { drop(L); delete live[jobId] } continue }
    if (L && now - L.stepStart > 120000) { drop(L); delete live[jobId]; L = null } // layar sempat tertidur
    if (!L) { if (r.ready) startCycle(jobId, model, r.master, now); continue }
    if (L.done) { if (now >= L.next) { delete live[jobId]; if (r.ready) startCycle(jobId, model, r.master, now) } continue }
    if (L.pause) { if (now >= L.pause) beginStep(L, L.i + 1, L.pause); continue }
    const end = L.stepStart + L.stepDur * 1000
    if (now < end) continue
    finishStep(L, end)
    if (L.i === L.segs.length - 1) {
      L.done = true
      L.next = end + 4000
      const { running, ...c } = snapshot(L, end)
      set((s) => {
        const p = { ...s.pending }
        delete p[L.id]
        return { pending: p, cycles: [...s.cycles, c].slice(-1500) }
      })
    } else L.pause = end + 200 + Math.random() * 700
  }
}
function drop(L) {
  // siklus terputus tidak dinilai, jadi tidak masuk riwayat
  if (state.pending?.[L.id]) set((s) => { const p = { ...s.pending }; delete p[L.id]; return { pending: p } })
}
/** Siklus menggantung dari sesi sebelumnya dibuang. */
if (state.pending && Object.keys(state.pending).length) { state = { ...state, pending: {} }; save() }

export const allCycles = (s) => [...s.cycles, ...Object.values(s.pending || {})]
export const findCycle = (s, id) => s.cycles.find((c) => c.id === id) || s.pending?.[id]
export const queueOf = (s) =>
  allCycles(s).flatMap((c) => c.steps.map((st, i) => ({ c, s: st, i })).filter((x) => needsDecision(x.s))).sort((a, b) => b.s.at - a.s.at)
export const openNg = (s) =>
  allCycles(s).flatMap((c) => c.steps.map((st, i) => ({ c, s: st, i })).filter((x) => x.s.decision?.res === 'ng' && !x.s.closed))

export function checkReminders(now = Date.now()) {
  const add = []
  const remind = { ...state.remind }
  for (const q of queueOf(state)) {
    const k = `${q.c.id}/${q.i}`
    const lv = escalation(q.s.at, now, state.rules)
    if (lv > (remind[k] || 0)) {
      remind[k] = lv
      add.push(notify({ kind: 'cek', title: lv === 2 ? `Naik ke SH: langkah ${q.i + 1} siklus ${q.c.no}` : `Pengingat GL: langkah ${q.i + 1} siklus ${q.c.no}`, text: `${jobOf(q.c.jobId).name}. Belum diputuskan lebih dari ${lv === 2 ? state.rules.escalateMin : state.rules.remindMin} menit.`, to: `/keputusan/${k}` }))
    }
  }
  if (add.length) set((s) => ({ remind, notifs: [...add, ...s.notifs] }))
}

/* ---------- Tindakan pengguna ---------- */
function patchStep(cycleId, i, fn) {
  const L = Object.values(live).find((x) => x.id === cycleId)
  if (L && !L.done) L.steps = L.steps.map((x, k) => (k === i ? fn(x) : x))
  const up = (c) => (c.id === cycleId ? { ...c, steps: c.steps.map((x, k) => (k === i ? fn(x) : x)) } : c)
  set((s) => ({ cycles: s.cycles.map(up), pending: Object.fromEntries(Object.entries(s.pending || {}).map(([k, c]) => [k, up(c)])) }))
}
export const decide = (cycleId, i, res, note) =>
  patchStep(cycleId, i, (x) => ({ ...x, closed: undefined, decision: { res, note, by: me().name, at: Date.now() } }))
export const closeNg = (cycleId, i, cause, action) =>
  patchStep(cycleId, i, (x) => ({ ...x, closed: { cause, action, by: me().name, at: Date.now() } }))

export function newMaster(jobId, model, dur) {
  const id = uid('m')
  const segs = jobOf(jobId).steps.map((s) => ({ s: null, e: null, hand: s.hand, minSec: state.rules.minSec, target: s.target, area: null }))
  set((s) => ({ masters: [...s.masters, { id, jobId, model, status: 'draft', dur, by: me().name, at: Date.now(), segs, note: '' }] }))
  return id
}
export const saveMaster = (id, p) => set((s) => ({ masters: s.masters.map((m) => (m.id === id ? { ...m, ...p } : m)) }))
const mName = (m) => `${jobOf(m.jobId).name}, ${m.model}`
export function sendMaster(id) {
  const m = state.masters.find((x) => x.id === id)
  saveMaster(id, { status: 'review', note: '', at: Date.now(), by: me().name })
  set((s) => ({ notifs: [notify({ kind: 'cek', title: `Master ${mName(m)} menunggu persetujuan`, text: `Dibuat oleh ${me().name}.`, to: `/review/${id}` }), ...s.notifs] }))
}
export function approve(id) {
  const m = state.masters.find((x) => x.id === id)
  set((s) => ({ masters: approveMaster(s.masters, id, me().name, Date.now()), notifs: [notify({ kind: 'ok', title: `Master ${mName(m)} disetujui`, text: `Disetujui oleh ${me().name}.`, to: `/review/${id}` }), ...s.notifs] }))
}
export function giveBack(id, note) {
  const m = state.masters.find((x) => x.id === id)
  saveMaster(id, { status: 'draft', note })
  set((s) => ({ notifs: [notify({ kind: 'ng', title: `Master ${mName(m)} dikembalikan`, text: note, to: `/anotasi/${id}` }), ...s.notifs] }))
}
export function setCamera(jobId, p) {
  const was = state.cameras.find((c) => c.jobId === jobId)
  set((s) => ({
    cameras: was ? s.cameras.map((c) => (c.jobId === jobId ? { ...c, ...p } : c)) : [...s.cameras, { jobId, on: true, url: '', since: Date.now(), ...p }],
    notifs: was && p.on !== undefined && p.on !== was.on
      ? [notify({ kind: p.on ? 'ok' : 'off', title: `Kamera ${jobOf(jobId).name} ${p.on ? 'menyala lagi' : 'mati'}`, text: p.on ? 'Pemantauan dilanjutkan.' : 'Pemantauan dijeda sampai kamera menyala.', to: `/posisi/${jobId}` }), ...s.notifs]
      : s.notifs,
  }))
}

/** Perbandingan AI dengan GL per job dan model kendaraan. */
export function compare(s) {
  const by = {}
  for (const m of s.masters.filter((x) => x.status !== 'archived')) by[`${m.jobId}|${m.model}`] ??= { jobId: m.jobId, model: m.model, ng: 0, same: 0, cek: 0, n: 0 }
  for (const c of s.cycles) {
    const k = by[`${c.jobId}|${c.model}`]
    if (!k) continue
    k.n++
    for (const st of c.steps) {
      if (!st.decision) continue
      if (st.res === 'cek') k.cek++
      else { k.ng++; if (finalRes(st) === st.res) k.same++ }
    }
  }
  return Object.values(by)
}

/* ---------- Rekaman video, disimpan di browser ---------- */
const mem = {}
const idb = () => new Promise((ok, no) => {
  const r = indexedDB.open('qualitycheckai', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('video')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
export async function putVideo(id, blob) {
  mem[id] = blob
  try { const d = await idb(); d.transaction('video', 'readwrite').objectStore('video').put(blob, id) } catch { /* tetap ada di memori */ }
}
export async function getVideo(id) {
  if (mem[id]) return mem[id]
  try {
    const d = await idb()
    return await new Promise((ok) => { const r = d.transaction('video').objectStore('video').get(id); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null) })
  } catch { return null }
}
