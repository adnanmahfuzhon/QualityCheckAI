// Inti QualityCheckAI: data, siklus live, dan semua tindakan pengguna beserta hak aksesnya.
// Dipakai server (server/index.js) dan versi pratinjau di browser (src/store.js).
import { fakeObs, makeSegs, minSecOf, demoUnits } from './data.js'
import { migrate } from './migrate.js'
import { createTracker } from './tracker.js'
import { judgeStep, readiness, approveMaster, annotationIssues, needsDecision, isOpenNg, escalation, finalRes, can, HANDS, ROLES, stepsOf, isMaster, jobsOf, taktOf, nextUnit, modelNow } from './logic.js'

const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export const fail = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }) }
const text = (v, label, max = 200, min = 1) => {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length < min) fail(`${label} wajib diisi.`)
  if (t.length > max) fail(`${label} terlalu panjang, maksimal ${max} huruf.`)
  return t
}
const num = (v, label, min, max) => (typeof v === 'number' && v >= min && v <= max ? v : fail(`${label} harus angka ${min} sampai ${max}.`))
const oneOf = (v, list, label) => (list.includes(v) ? v : fail(`${label} tidak dikenal.`))

export const allCycles = (s) => [...s.cycles, ...Object.values(s.pending || {})]
export const findCycle = (s, id) => s.cycles.find((c) => c.id === id) || s.pending?.[id]
const stepsWhere = (s, f) => allCycles(s).flatMap((c) => c.steps.map((st, i) => ({ c, s: st, i })).filter((x) => f(x.s)))
export const queueOf = (s) => stepsWhere(s, needsDecision).sort((a, b) => b.s.at - a.s.at)
export const openNg = (s) => stepsWhere(s, isOpenNg)
export const isOpenCycle = (c) => c.steps.some((x) => needsDecision(x) || isOpenNg(x))
/** Memori hanya menyimpan siklus terbaru dan yang belum selesai diputuskan. */
export const keepRecent = (cycles, n) => (cycles.length <= n ? cycles : cycles.filter((c, i) => i >= cycles.length - n || isOpenCycle(c)))

/** Perbandingan AI dengan GL per job dan model kendaraan. */
export function compare(masters, cycles) {
  const by = {}
  for (const m of masters.filter(isMaster)) by[`${m.jobId}|${m.model}`] ??= { jobId: m.jobId, model: m.model, ng: 0, same: 0, cek: 0, n: 0 }
  for (const c of cycles) {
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

/**
 * onChange(sebelum, sesudah) dipanggil setiap data berubah, onLive(jobId, siklus|null) setiap siklus live berubah.
 * simulate: siklus live dibuat sendiri. Kalau false, siklus hanya datang dari ingest().
 */
export function createCore(initial, { onChange = () => {}, onLive = () => {}, simulate = false, keep = 1500 } = {}) {
  let state = migrate({ ...initial, pending: {} }, simulate)
  const live = {}, trackers = {}
  const set = (fn) => { const prev = state; state = { ...state, ...fn(state) }; onChange(prev, state) }
  const jobOf = (id) => state.jobs.find((j) => j.id === id) || fail('Job tidak ditemukan.', 404)
  const masterOf = (id, status, msg) => { const m = state.masters.find((x) => x.id === id); if (!m) fail('Master tidak ditemukan.', 404); if (m.status !== status) fail(msg, 409); return m }
  const camOf = (jobId) => state.cameras.find((c) => c.jobId === jobId)
  const ids = (v, list, label) => (Array.isArray(v) ? [...new Set(v)].map((x) => oneOf(x, list.map((y) => y.id), label)) : fail(`${label} tidak dikenal.`))
  /** Apakah job ini ada di area pengguna. */
  const sees = (u, jobId) => { const ok = jobsOf(u, state.areas); return !ok || !jobId || ok.has(jobId) }
  const mName = (m) => `${jobOf(m.jobId).name}, ${m.model}`
  const notify = (n) => ({ id: uid('n'), at: Date.now(), read: false, ...n })
  const addNotif = (s, ...n) => [...n.map(notify), ...s.notifs].slice(0, 200)

  /* ---------- Siklus live ---------- */
  const touch = (jobId) => onLive(jobId, live[jobId] || null)
  const snapshot = (L, at) => {
    const work = L.steps.reduce((a, s) => a + s.dur, 0), dur = (at - L.start) / 1000
    return { id: L.id, no: L.no, jobId: L.jobId, model: L.model, operatorId: L.operatorId, unit: L.unit, start: L.start, end: at, work, dur, idle: Math.max(0, dur - work), takt: L.takt, steps: L.steps, running: true }
  }
  function startCycle(jobId, model, master, at) {
    const no = (state.counter[jobId] || 0) + 1, unit = state.select[jobId] === 'auto' ? nextUnit(state, jobId) : null
    set((s) => ({ counter: { ...s.counter, [jobId]: no }, ...(unit && { pos: { ...s.pos, [jobId]: unit.id } }) }))
    const op = state.operators.find((o) => o.on && o.jobId === jobId)
    return (live[jobId] = { jobId, model, no, id: `${jobId}-${no}`, operatorId: op?.id || null, takt: taktOf(state, jobId), unit, start: at, segs: master.segs, names: stepsOf(jobOf(jobId), model).map((s) => s.name), steps: [], masterId: master.id, i: 0, stepStart: at, stepDur: null, pause: at, conf: null, seen: Date.now() })
  }
  function beginStep(L, i, at, conf = null) {
    Object.assign(L, { i, stepStart: at, pause: 0, stepDur: null, conf })
  }
  function finishStep(L, obs, dur, at) {
    const i = L.steps.length, g = L.segs[i]
    const s = { name: L.names[i], target: g.target, dur, ...judgeStep(obs, g.hand, state.rules, g.minSec), at }
    L.steps = [...L.steps, s]
    if (s.res !== 'ok') set((st) => ({
      notifs: addNotif(st, { kind: s.res, title: `Langkah ${i + 1} siklus ${L.no} ${s.res === 'ng' ? 'dinilai NG' : 'perlu dicek'}`, jobId: L.jobId, text: `${jobOf(L.jobId).name}. ${s.reason}`, to: `/keputusan/${L.id}/${i}` }),
      pending: { ...st.pending, [L.id]: snapshot(L, at) },
    }))
  }
  const skipTo = (L, n, at) => { while (L.steps.length < n) finishStep(L, { skipped: true, left: 0, right: 0 }, 0, at) }
  function endCycle(L, at) {
    L.done = true
    const { running, ...c } = snapshot(L, at)
    set((s) => { const pending = { ...s.pending }; delete pending[L.id]; return { pending, cycles: keepRecent([...s.cycles, c], keep) } })
  }
  /** Siklus terputus tidak dinilai, jadi tidak masuk riwayat. */
  function drop(jobId) {
    const L = live[jobId]
    if (!L) return
    delete live[jobId]
    if (state.pending[L.id]) set((s) => { const pending = { ...s.pending }; delete pending[L.id]; return { pending } })
    touch(jobId)
  }

  /* Simulasi, dipakai selama kamera dan AI asli belum tersambung. */
  function simBegin(L, i, at) {
    const x = Math.random(), kind = x < 0.035 ? 'cek' : x < 0.05 ? 'ng' : x < 0.055 ? 'skip' : 'ok', g = L.segs[i]
    const dur = kind === 'skip' ? 0.2 : +(g.target * (0.78 + Math.random() * 0.2)).toFixed(1)
    beginStep(L, i, at, 86 + Math.floor(Math.random() * 11))
    L.stepDur = dur
    L.obs = fakeObs(dur, g.hand, kind)
  }
  function advance(now = Date.now()) {
    for (const { jobId } of state.cameras) {
      if (!jobId) continue
      if (simulate && !nextUnit(state, jobId)) receive(demoUnits((state.counter[jobId] || 0) + 1, 40))
      const r = readiness(state, jobId, modelNow(state, jobId))
      let L = live[jobId]
      if (L && (!r.cam.on || now - (simulate ? L.stepStart : L.seen) > (simulate ? 120000 : 300000))) { drop(jobId); L = null }
      if (!simulate) continue
      const begin = () => { if (r.ready) { simBegin(startCycle(jobId, modelNow(state, jobId), r.master, now), 0, now); touch(jobId) } }
      if (!L) { begin(); continue }
      if (L.done) { if (now >= L.next) { delete live[jobId]; if (r.ready) begin(); else touch(jobId) } continue }
      if (L.pause) { if (now >= L.pause) { simBegin(L, L.i + 1, L.pause); touch(jobId) } continue }
      const end = L.stepStart + L.stepDur * 1000
      if (now < end) continue
      finishStep(L, L.obs, L.stepDur, end)
      if (L.steps.length === L.segs.length) { L.next = end + 4000; endCycle(L, end) } else L.pause = end + 200 + Math.random() * 700
      touch(jobId)
    }
  }

  /**
   * Pintu masuk hasil dari program AI. Program AI hanya mengirim pengamatan, penilaian OK/NG tetap di sini.
   * { type: 'start'|'step'|'step-end'|'end'|'cancel'|'camera', jobId, at?, step?, conf?, dur?, obs?, on? }
   */
  function ingest(e) {
    const job = jobOf(e?.jobId), now = Date.now(), at = e.at == null ? now : num(e.at, 'Waktu', now - 600000, now + 60000)
    if (e.type === 'camera') { setCam((camOf(job.id) || fail('Job ini belum punya kamera.', 409)).id, { on: !!e.on }); return { ok: true } }
    if (e.type === 'frame') return frame(job, e, at)
    if (e.type === 'start') {
      // unitId: identitas yang terbaca di line, dipakai membetulkan urutan kalau berbeda dari manifest
      if (e.unitId != null) {
        const k = state.manifest.units.findIndex((x) => x.id === e.unitId)
        if (k < 0) fail('Unit ini tidak ada di manifest.', 404)
        set((s) => ({ pos: { ...s.pos, [job.id]: s.manifest.units[k - 1]?.id }, select: { ...s.select, [job.id]: 'auto' } }))
      }
      const model = e.model == null ? modelNow(state, job.id) : oneOf(e.model, state.models, 'Model kendaraan')
      const r = readiness(state, job.id, model)
      if (!r.ready) fail(`${job.name} belum siap dinilai. ${r.why}.`, 409)
      if (live[job.id] && !live[job.id].done) drop(job.id)
      const L = startCycle(job.id, model, r.master, at)
      touch(job.id)
      return { ok: true, cycleId: L.id, model, ai: r.cam.aiId, steps: L.segs }
    }
    const L = live[job.id]
    if (!L || L.done) fail('Tidak ada siklus yang berjalan.', 409)
    L.seen = now
    if (e.type === 'cancel') { drop(job.id); return { ok: true } }
    if (e.type === 'step' || e.type === 'step-end') {
      const n = num(e.step, 'Nomor langkah', 1, L.segs.length) - 1
      if (!Number.isInteger(n)) fail('Nomor langkah harus bilangan bulat.')
      if (n < L.steps.length) fail(`Langkah ${n + 1} sudah dinilai.`, 409)
      let obs, dur
      if (e.type === 'step-end') {
        const sec = (k) => num(e.obs?.[k] ?? 0, k, 0, 3600)
        obs = { left: sec('left'), right: sec('right'), hiddenLeft: sec('hiddenLeft'), hiddenRight: sec('hiddenRight') }
        dur = num(e.dur, 'Lama langkah', 0, 3600)
      }
      skipTo(L, n, at)
      if (!obs) beginStep(L, n, at, e.conf == null ? null : num(e.conf, 'Keyakinan', 0, 100))
      else { finishStep(L, obs, dur, at); L.i = n; L.pause = at }
    } else if (e.type === 'end') { skipTo(L, L.segs.length, at); L.i = L.segs.length - 1; endCycle(L, at) } else fail('Jenis kejadian tidak dikenal.')
    touch(job.id)
    return { ok: true, results: L.steps.map((x) => x.res) }
  }

  /** Satu gambar dari program AI: titik tangan dan kotak objek. Pindah langkah ditentukan aturan di tracker.js. */
  /** Siklus yang macet: operator pergi, atau langkah terakhir tidak terlihat. Lebih dari separuh jalan dinilai, selain itu dibuang. */
  function stall(job, at) {
    const L = live[job.id]
    if (!L || L.done || simulate) return
    const moved = Math.max(L.stepStart, L.pause || 0, L.steps.at(-1)?.at || 0), wait = Math.max(state.rules.stallSec, 3 * (L.segs[Math.min(L.steps.length, L.segs.length - 1)]?.target || 0))
    if (at - moved < wait * 1000) return
    if (L.steps.length >= L.segs.length / 2) { ingest({ type: 'end', jobId: job.id, at: moved }); return }
    drop(job.id)
    set((s) => ({ notifs: addNotif(s, { kind: 'off', jobId: job.id, title: `Siklus ${L.no} tidak dinilai`, text: `${job.name}. Terhenti di langkah ${L.steps.length + 1} selama ${Math.round(wait)} detik.`, to: '/live/' + job.id }) }))
  }
  function frame(job, e, at) {
    const pt = (p) => (p == null ? null : { x: num(p.x, 'Titik tangan', -1, 2), y: num(p.y, 'Titik tangan', -1, 2) })
    if (e.objects != null && (!Array.isArray(e.objects) || e.objects.length > 200)) fail('Maksimal 200 objek per gambar.')
    const byName = new Map(state.labels.map((l) => [l.name.toLowerCase(), l.id]))
    const f = { at, left: pt(e.left), right: pt(e.right), objects: (e.objects || []).map((o) => ({ label: byName.get(String(o?.label).toLowerCase()), ...Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, num(o?.[k], 'Kotak objek', -1, 2)])) })) }
    const had = live[job.id]?.steps.length || 0, was = live[job.id]?.id
    stall(job, at)
    const L = live[job.id], T = trackers[job.id]
    if (!T || (T.cycle && (T.cycle !== L?.id || L.done)) || (!T.cycle && T.model !== modelNow(state, job.id))) {
      const r = readiness(state, job.id, modelNow(state, job.id))
      if (!r.ready) return { ok: true, idle: r.why }
      trackers[job.id] = { model: modelNow(state, job.id), cycle: null, run: createTracker(r.master.segs, state.rules) }
    }
    const X = trackers[job.id], out = X.run.frame(f)
    if (live[job.id] && !live[job.id].done) live[job.id].seen = Date.now()
    for (const ev of out) { const r = ingest({ ...ev, jobId: job.id, at: Math.max(at, Date.now() - 590000) }); if (ev.type === 'start') X.cycle = r.cycleId }
    const N = live[job.id], bad = []
    // langkah yang baru dinilai tidak OK, supaya perangkat kamera menyimpan klipnya
    if (N) for (let i = N.id === was ? had : 0; i < N.steps.length; i++) if (N.steps[i].res !== 'ok') bad.push({ cycleId: N.id, i, from: N.steps[i].at - Math.max(N.steps[i].dur, 3) * 1000 - 1000, to: N.steps[i].at + 500 })
    return { ok: true, step: N && !N.done ? N.i + 1 : null, events: out.map((x) => x.type), ...(bad.length && { bad }) }
  }

  /**
   * Penugasan operator dari Henkaten Board, satu baris per job: { jobId, nik, name, shift? }. nik kosong berarti tidak ada operator.
   * Job yang tidak disebut tidak berubah. Siklus yang sedang berjalan tetap atas nama operator yang memulainya.
   */
  function assign(rows, by = null) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 500) fail('Kirim 1 sampai 500 baris penugasan.')
    const list = rows.map((r) => {
      const jobId = jobOf(r?.jobId).id
      if (r.nik == null || r.nik === '') return { jobId, nik: null }
      return { jobId, nik: text(String(r.nik), 'Nomor induk', 30), name: text(r.name, 'Nama operator', 80), shift: r.shift ? text(r.shift, 'Shift', 30) : null }
    })
    if (new Set(list.map((r) => r.jobId)).size < list.length) fail('Satu job hanya boleh satu kali dalam satu kiriman.')
    const niks = list.filter((r) => r.nik).map((r) => r.nik)
    if (new Set(niks).size < niks.length) fail('Satu operator tidak bisa berada di dua job.')
    const at = Date.now(), jobs = new Set(list.map((r) => r.jobId)), byNik = new Map(list.filter((r) => r.nik).map((r) => [r.nik, r]))
    const old = state.operators, next = old.map((o) => {
      const r = byNik.get(o.nik)
      if (!r) return o.on && jobs.has(o.jobId) ? { ...o, on: false } : o
      byNik.delete(o.nik)
      const same = o.on && o.jobId === r.jobId, shift = r.shift || o.shift
      return same && o.name === r.name && o.shift === shift ? o : { ...o, name: r.name, shift, jobId: r.jobId, on: true, since: same ? o.since : at }
    })
    for (const r of byNik.values()) next.push({ id: uid('o'), nik: r.nik, name: r.name, shift: r.shift || '-', jobId: r.jobId, on: true, since: at })
    const on = (l, id) => l.find((o) => o.on && o.jobId === id)
    const changes = state.jobs.map((j) => [j.id, on(old, j.id), on(next, j.id)]).filter(([, a, b]) => a?.id !== b?.id).map(([jobId, a, b]) => ({ id: uid('g'), at, jobId, from: a?.name || null, to: b?.name || null, ...(by && { by }) }))
    set((s) => ({ operators: next, henkaten: { ...s.henkaten, ...(by ? {} : { at }), changes: [...changes, ...s.henkaten.changes].slice(0, 50) } }))
    return { ok: true, changed: changes.length }
  }

  /** Manifest produksi: daftar unit berurutan. Unit yang sudah ada diperbarui, yang baru ditambah di belakang. */
  function receive(list) {
    if (!Array.isArray(list) || !list.length || list.length > 1000) fail('Kirim 1 sampai 1000 unit.')
    const opt = (v, l) => (v == null || v === '' ? null : text(String(v), l, 40))
    const units = list.map((u) => {
      const v = { seq: opt(u?.seq, 'Sequence'), suffix: opt(u?.suffix, 'Suffix'), vin: opt(u?.vin, 'VIN'), model: text(u?.model, 'Model kendaraan', 60), ...(u.plantId && { plantId: oneOf(u.plantId, state.plants.map((p) => p.id), 'Plant') }) }
      const id = opt(u.id, 'ID unit') || v.vin || v.seq || fail('Setiap unit butuh id, VIN, atau sequence.')
      return { id, ...v }
    })
    set((s) => ({ manifest: { at: Date.now(), units: units.reduce(upsert, s.manifest.units).slice(-1000) } }))
    return { ok: true, total: state.manifest.units.length }
  }

  function checkReminders(now = Date.now()) {
    const add = [], remind = { ...state.remind }
    for (const q of queueOf(state)) {
      const k = `${q.c.id}/${q.i}`, lv = escalation(q.s.at, now, state.rules)
      if (lv <= (remind[k] || 0)) continue
      remind[k] = lv
      add.push({ kind: 'cek', title: `${lv === 2 ? 'Naik ke SH' : 'Pengingat GL'}: langkah ${q.i + 1} siklus ${q.c.no}`, jobId: q.c.jobId, text: `${jobOf(q.c.jobId).name}. Belum diputuskan lebih dari ${lv === 2 ? state.rules.escalateMin : state.rules.remindMin} menit.`, to: `/keputusan/${k}` })
    }
    if (add.length) set((s) => ({ remind, notifs: addNotif(s, ...add) }))
  }

  /* ---------- Tindakan pengguna ---------- */
  function patchStep(cycleId, i, check, fn) {
    const c = findCycle(state, cycleId)
    const st = Number.isInteger(i) && c?.steps[i]
    if (!st) fail('Langkah ini tidak ditemukan. Siklusnya mungkin terputus.', 404)
    check(st)
    const L = Object.values(live).find((x) => x.id === cycleId)
    const up = (x) => ({ ...x, steps: x.steps.map((y, k) => (k === i ? fn(y) : y)) })
    if (L) L.steps = up(L).steps
    if (state.pending[cycleId]) set((s) => ({ pending: { ...s.pending, [cycleId]: up(s.pending[cycleId]) } }))
    else set((s) => ({ cycles: s.cycles.map((x) => (x.id === cycleId ? up(x) : x)) }))
    if (L) touch(L.jobId)
  }
  function setCam(id, p) {
    const was = state.cameras.find((c) => c.id === id) || fail('Kamera tidak ditemukan.', 404), jobId = p.jobId === undefined ? was.jobId : p.jobId
    const flip = p.on !== undefined && p.on !== was.on, name = `Kamera ${was.jobId ? jobOf(was.jobId).name : was.name}`
    set((s) => ({
      cameras: s.cameras.map((c) => (c.id === id ? { ...c, ...p, ...(flip && { since: Date.now() }) } : c)),
      notifs: flip ? addNotif(s, { kind: p.on ? 'ok' : 'off', jobId, title: `${name} ${p.on ? 'menyala lagi' : 'mati'}`, text: p.on ? 'Pemantauan dilanjutkan.' : 'Pemantauan dijeda sampai kamera menyala.', to: `/posisi/${id}` }) : s.notifs,
    }))
    if (was.jobId && ((flip && !p.on) || jobId !== was.jobId)) drop(was.jobId)
  }
  const upMaster = (id, p) => set((s) => ({ masters: s.masters.map((m) => (m.id === id ? { ...m, ...p } : m)) }))
  const upsert = (list, x) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x])
  const cleanStep = (x) => ({ name: text(x?.name, 'Nama langkah', 160), target: num(x.target, 'Target waktu', 0.1, 3600), hand: oneOf(x.hand, Object.keys(HANDS), 'Tangan'), ...(x.variant && { variant: text(x.variant, 'Varian', 60) }), ...(x.eis && { eis: text(x.eis, 'Nomor EIS', 40) }) })

  const cleanSteps = (l) => { if (!Array.isArray(l) || !l.length || l.length > 100) fail('Isi 1 sampai 100 langkah.'); return l.map(cleanStep) }
  function addVersion(u, jobId, model, name, steps) {
    const id = uid('v'), no = Math.max(0, ...state.versions.filter((v) => v.jobId === jobId && v.model === model).map((v) => v.no)) + 1
    set((s) => ({ versions: [...s.versions, { id, jobId, model, no, name, steps, by: u.name, at: Date.now(), from: null, to: null }] }))
    return id
  }
  /** Memakai satu versi urutan kerja. Master mengikuti versinya: yang lama disimpan, dan kembali kalau versinya dipakai lagi. */
  function putVersion(id) {
    const v = state.versions.find((x) => x.id === id) || fail('Versi tidak ditemukan.', 404), { jobId, model } = v, job = jobOf(jobId), old = job.ver[model], now = Date.now()
    if (old === id) fail('Versi ini sudah dipakai.', 409)
    const same = (m) => m.jobId === jobId && m.model === model
    let masters = state.masters.map((m) => (!same(m) ? m : isMaster(m) ? { ...m, was: m.status, status: 'archived', archivedAt: now, steps: stepsOf(job, model) } : m.ver === id && m.was ? { ...m, status: m.was, was: undefined } : m))
    // mode contoh memakai master tiruan supaya urutan barunya langsung terlihat di Live
    if (simulate && !masters.some((m) => same(m) && m.status === 'approved')) {
      const dur = +v.steps.reduce((a, x) => a + x.target, 0).toFixed(1)
      masters = [...masters, { id: uid('m'), jobId, model, status: 'approved', dur, by: 'Data contoh', at: now, approvedBy: 'Data contoh', approvedAt: now, segs: makeSegs(v.steps, dur), note: '', ver: id }]
    }
    set((s) => ({
      masters, versions: s.versions.map((x) => (x.id === id ? { ...x, from: now, to: null } : x.id === old ? { ...x, to: now } : x)),
      jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, steps: { ...j.steps, [model]: v.steps }, ver: { ...j.ver, [model]: id } } : j)),
    }))
    if (live[jobId]?.model === model) drop(jobId)
  }

  // nama: [hak yang dibutuhkan, fungsi(user, isi)]
  const ACTIONS = {
    decide: ['putuskan', (u, { cycleId, i, res, note = '' }) => {
      oneOf(res, ['ok', 'ng'], 'Keputusan')
      const d = { res, note: text(note, 'Catatan', 500, 0), by: u.name, at: Date.now() }
      patchStep(cycleId, i, (x) => { if (x.decision) fail(`Sudah diputuskan oleh ${x.decision.by}.`, 409); if (x.res === 'ok') fail('Langkah ini sudah OK.', 409) }, (x) => ({ ...x, decision: d }))
    }],
    closeNg: ['putuskan', (u, { cycleId, i, cause, action }) => {
      const d = { cause: text(cause, 'Penyebab', 500), action: text(action, 'Tindakan', 500), by: u.name, at: Date.now() }
      patchStep(cycleId, i, (x) => { if (!isOpenNg(x)) fail('NG ini sudah ditutup atau belum diputuskan.', 409) }, (x) => ({ ...x, closed: d }))
    }],
    selectModel: ['anotasi', (u, { jobId, model }) => { jobOf(jobId); oneOf(model, ['auto', ...state.models], 'Model kendaraan'); set((s) => ({ select: { ...s.select, [jobId]: model } })) }],
    skipUnit: ['anotasi', (u, { jobId, unitId }) => {
      const n = nextUnit(state, jobOf(jobId).id)
      if (!n || n.id !== unitId) fail('Unit ini sudah lewat.', 409)
      set((s) => ({ pos: { ...s.pos, [jobId]: n.id } }))
    }],
    newMaster: ['anotasi', (u, { jobId, model, dur }) => {
      const id = uid('m'), steps = stepsOf(jobOf(jobId), oneOf(model, state.models, 'Model kendaraan'))
      if (!steps.length) fail(`Belum ada urutan kerja untuk ${model}.`, 409)
      num(dur, 'Lama rekaman', steps.length * 0.5, 3600)
      const r = state.cameras.find((c) => c.jobId === jobId)
      if (!r?.ref || !r.on) fail('Kamera belum siap untuk merekam.', 409)
      const segs = steps.map((s) => ({ s: null, e: null, hand: s.hand, minSec: minSecOf(s, state.rules.minSec), target: s.target, area: null, when: 'tangan' }))
      set((s) => ({ masters: [...s.masters, { id, jobId, model, status: 'draft', dur, by: u.name, at: Date.now(), segs, note: '', ver: jobOf(jobId).ver[model] }] }))
      return id
    }],
    saveSeg: ['anotasi', (u, { id, k, patch }) => {
      const m = masterOf(id, 'draft', 'Anotasi ini sudah dikirim.')
      if (!Number.isInteger(k) || !m.segs[k]) fail('Langkah tidak ditemukan.', 404)
      const p = {}
      for (const t of ['s', 'e']) if (patch[t] !== undefined) p[t] = patch[t] === null ? null : num(patch[t], 'Waktu', 0, m.dur)
      if (patch.hand !== undefined) p.hand = oneOf(patch.hand, Object.keys(HANDS), 'Tangan')
      if (patch.minSec !== undefined) p.minSec = num(patch.minSec, 'Waktu minimal', 0.1, 600)
      if (patch.target !== undefined) p.target = num(patch.target, 'Target waktu', 0.5, 3600)
      if (patch.when != null) p.when = oneOf(patch.when, ['tangan', 'objek', 'urut'], 'Pemicu')
      if (patch.obj != null) p.obj = oneOf(patch.obj, state.labels.map((l) => l.id), 'Objek')
      if (patch.area === null) p.area = null
      if (patch.area) p.area = Object.fromEntries(['x', 'y', 'w', 'h'].map((a) => [a, num(patch.area[a], 'Area kerja', 0, 1)]))
      upMaster(id, { segs: m.segs.map((g, n) => (n === k ? { ...g, ...p } : g)) })
    }],
    // Kotak pada satu gambar video, untuk data latih YOLO. Tidak mengubah penilaian, jadi boleh dilengkapi kapan saja.
    saveBoxes: ['anotasi', (u, { id, t, boxes }) => {
      const m = state.masters.find((x) => x.id === id) || fail('Master tidak ditemukan.', 404)
      const at = Math.round(num(t, 'Waktu', 0, m.dur) * 10) / 10, key = `${id}@${at}`
      if (!Array.isArray(boxes) || boxes.length > 100) fail('Maksimal 100 kotak per gambar.')
      const ids = state.labels.map((l) => l.id), v = (n) => Math.round(num(n, 'Kotak', 0, 1) * 1e4) / 1e4
      const clean = boxes.map((b) => {
        const o = { label: oneOf(b?.label, ids, 'Label'), x: v(b.x), y: v(b.y), w: v(b.w), h: v(b.h) }
        if (o.w < 0.004 || o.h < 0.004 || o.x + o.w > 1.001 || o.y + o.h > 1.001) fail('Ukuran kotak salah.')
        return b.draft ? { ...o, draft: true, score: num(b.score ?? 0, 'Keyakinan', 0, 1) } : o
      })
      if (!state.marks.some((x) => x.id === key) && state.marks.filter((x) => x.masterId === id && x.boxes.length).length >= 600) fail('Maksimal 600 gambar per rekaman.')
      set((s) => ({ marks: upsert(s.marks, { id: key, masterId: id, t: at, by: u.name, at: Date.now(), boxes: clean }) }))
    }],
    addLabel: ['anotasi', (u, { name }) => {
      const n = text(name, 'Nama label', 40)
      if (state.labels.some((l) => l.name.toLowerCase() === n.toLowerCase())) fail('Label ini sudah ada.', 409)
      if (state.labels.length >= 80) fail('Maksimal 80 label.')
      const id = uid('l')
      set((s) => ({ labels: [...s.labels, { id, name: n }] }))
      return id
    }],
    renameLabel: ['anotasi', (u, { id, name }) => {
      const n = text(name, 'Nama label', 40)
      if (!state.labels.some((l) => l.id === id)) fail('Label tidak ditemukan.', 404)
      if (state.labels.some((l) => l.id !== id && l.name.toLowerCase() === n.toLowerCase())) fail('Label ini sudah ada.', 409)
      set((s) => ({ labels: s.labels.map((l) => (l.id === id ? { ...l, name: n } : l)) }))
    }],
    removeLabel: ['anotasi', (u, { id }) => {
      if (state.marks.some((m) => m.boxes.some((b) => b.label === id)) || state.masters.some((m) => m.segs?.some((g) => g.obj === id))) fail('Label ini masih dipakai di anotasi.', 409)
      if (state.labels.length < 2) fail('Harus ada minimal satu label.')
      set((s) => ({ labels: s.labels.filter((l) => l.id !== id) }))
    }],
    sendMaster: ['anotasi', (u, { id }) => {
      const m = masterOf(id, 'draft', 'Anotasi ini sudah dikirim.'), bad = annotationIssues(m.segs, stepsOf(jobOf(m.jobId), m.model))
      if (bad.length) fail(bad[0] + '.')
      upMaster(id, { status: 'review', note: '', at: Date.now(), by: u.name })
      set((s) => ({ notifs: addNotif(s, { kind: 'cek', jobId: m.jobId, title: `Master ${mName(m)} menunggu persetujuan`, text: `Dibuat oleh ${u.name}.`, to: `/review/${id}` }) }))
    }],
    approve: ['setujui', (u, { id }) => {
      const m = masterOf(id, 'review', 'Master ini sudah diproses.')
      set((s) => ({ masters: approveMaster(s.masters, id, u.name, Date.now()), notifs: addNotif(s, { kind: 'ok', jobId: m.jobId, title: `Master ${mName(m)} disetujui`, text: `Disetujui oleh ${u.name}.`, to: `/review/${id}` }) }))
    }],
    giveBack: ['setujui', (u, { id, note }) => {
      const m = masterOf(id, 'review', 'Master ini sudah diproses.'), t = text(note, 'Catatan', 500)
      upMaster(id, { status: 'draft', note: t })
      set((s) => ({ notifs: addNotif(s, { kind: 'ng', jobId: m.jobId, title: `Master ${mName(m)} dikembalikan`, text: t, to: `/anotasi/${id}` }) }))
    }],
    // Urutan kerja per model kendaraan. Selama belum ada master, versi yang dipakai boleh diubah langsung.
    saveSteps: ['anotasi', (u, { jobId, model, steps }) => {
      const job = jobOf(jobId), l = cleanSteps(steps)
      oneOf(model, state.models, 'Model kendaraan')
      if (state.masters.some((m) => m.jobId === jobId && m.model === model && isMaster(m))) fail('Langkah dikunci karena sudah dipakai rekaman master. Impor versi baru untuk menggantinya.', 409)
      const ver = job.ver[model]
      if (!ver) { putVersion(addVersion(u, jobId, model, 'Diisi di aplikasi', l)); return }
      set((s) => ({ versions: s.versions.map((v) => (v.id === ver ? { ...v, steps: l } : v)), jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, steps: { ...j.steps, [model]: l } } : j)) }))
    }],
    // Versi baru dari file. use: langsung dipakai. Kalau tidak, disimpan dulu.
    importSteps: ['anotasi', (u, { jobId, model, steps, name, file, use }) => {
      jobOf(jobId); oneOf(model, state.models, 'Model kendaraan')
      const l = cleanSteps(steps), n = name ? text(name, 'Nama job', 80) : null
      const id = addVersion(u, jobId, model, file ? text(file, 'Nama file', 120) : 'Impor', l)
      if (n) set((s) => ({ jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, name: n } : j)) }))
      if (use) putVersion(id)
      return id
    }],
    useVersion: ['anotasi', (u, { id }) => { putVersion(id) }],
    // Takt time satu plant. Siklus yang sudah selesai tetap memakai takt time saat itu.
    setTakt: ['anotasi', (u, { plantId, takt }) => {
      const v = num(takt, 'Takt time', 1, 3600)
      if (!state.plants.some((p) => p.id === plantId)) fail('Plant tidak ditemukan.', 404)
      set((s) => ({ plants: s.plants.map((p) => (p.id === plantId ? { ...p, takt: v } : p)) }))
      for (const j of state.jobs) if (j.plantId === plantId && live[j.id] && !live[j.id].done) { live[j.id].takt = v; touch(j.id) }
    }],
    // Rekaman tambahan untuk melatih YOLO. Tidak menjadi acuan penilaian.
    newClip: ['anotasi', (u, { jobId, model, dur, name }) => {
      const id = uid('m')
      jobOf(jobId); oneOf(model, state.models, 'Model kendaraan')
      set((s) => ({ masters: [...s.masters, { id, jobId, model, status: 'latih', name: text(name, 'Nama rekaman', 120), dur: num(dur, 'Lama rekaman', 0.5, 7200), by: u.name, at: Date.now(), segs: [], note: '' }] }))
      return id
    }],
    removeClip: ['anotasi', (u, { id }) => {
      masterOf(id, 'latih', 'Hanya rekaman data latih yang bisa dihapus.')
      set((s) => ({ masters: s.masters.map((m) => (m.id === id ? { ...m, status: 'hapus' } : m)), marks: s.marks.map((m) => (m.masterId === id && m.boxes.length ? { ...m, boxes: [] } : m)) }))
    }],
    setCamera: ['atur', (u, { id, url, ref, on }) => {
      const p = {}
      if (url !== undefined) p.url = text(url, 'Alamat kamera', 500)
      if (ref) { p.ref = { at: Date.now(), by: u.name }; p.moved = false }
      if (on !== undefined) p.on = !!on
      setCam(id, p)
    }],
    // Mapping kamera x job x model AI
    saveMap: ['atur', (u, { id, name, url, jobId, aiId }) => {
      const was = id && (state.cameras.find((c) => c.id === id) || fail('Kamera tidak ditemukan.', 404))
      const v = { name: text(name, 'Nama kamera', 60), url: text(url || 'perangkat', 'Alamat kamera', 500), jobId: jobId ? jobOf(jobId).id : null, aiId: oneOf(aiId, ['bawaan', ...state.detectors.map((d) => d.id)], 'Model AI') }
      const other = state.cameras.find((c) => c.id !== id && c.name.toLowerCase() === v.name.toLowerCase()), busy = v.jobId && state.cameras.find((c) => c.id !== id && c.jobId === v.jobId)
      if (other) fail('Nama kamera ini sudah dipakai.', 409)
      if (busy) fail(`Job ini sudah memakai ${busy.name}. Lepas dulu dari kamera itu.`, 409)
      if (!was) { const c = { id: uid('c'), on: false, ref: null, since: Date.now(), ...v }; set((s) => ({ cameras: [...s.cameras, c] })); return c.id }
      // foto acuan dibuat untuk job lama, jadi posisi harus disimpan ulang
      setCam(id, { ...v, ...(v.jobId !== was.jobId && { ref: null }) })
      return id
    }],
    removeDetector: ['atur', (u, { id }) => {
      const used = state.cameras.find((c) => c.aiId === id)
      if (used) fail(`Model ini masih dipakai ${used.name}.`, 409)
      set((s) => ({ detectors: s.detectors.filter((d) => d.id !== id) }))
    }],
    saveArea: ['atur', (u, { id, name, jobIds }) => {
      if (id && !state.areas.some((a) => a.id === id)) fail('Area tidak ditemukan.', 404)
      const v = { id: id || uid('a'), name: text(name, 'Nama area', 60), jobIds: ids(jobIds, state.jobs, 'Job') }
      if (state.areas.some((a) => a.id !== v.id && a.name.toLowerCase() === v.name.toLowerCase())) fail('Nama area ini sudah ada.', 409)
      set((s) => ({ areas: upsert(s.areas, v) }))
      return v.id
    }],
    removeArea: ['atur', (u, { id }) => {
      const used = state.users.find((x) => x.areas?.includes(id))
      if (used) fail(`Area ini masih dipakai ${used.name}.`, 409)
      set((s) => ({ areas: s.areas.filter((a) => a.id !== id) }))
    }],
    // hanya untuk mode contoh, meniru pergantian operator di Henkaten Board
    // Dipakai selama Henkaten belum tersambung. Sesudah tersambung, kiriman Henkaten yang berlaku.
    setOperator: ['anotasi', (u, { jobId, id, name, nik, shift }) => {
      if (id === null) { assign([{ jobId, nik: null }], u.name); return null }
      const o = id ? state.operators.find((x) => x.id === id) || fail('Operator tidak ditemukan.', 404) : { nik: nik || uid('M'), name, shift }
      assign([{ jobId, nik: o.nik, name: o.name, shift: o.shift }], u.name)
      return o.name
    }],
    stopCycle: ['anotasi', (u, { jobId, judge }) => {
      const L = live[jobOf(jobId).id]
      if (simulate) fail('Tidak tersedia di mode contoh.', 403)
      if (!L || L.done) fail('Tidak ada siklus yang berjalan.', 409)
      delete trackers[jobId]
      if (judge) ingest({ type: 'end', jobId }); else drop(jobId)
    }],
    demoSwap: ['anotasi', (u, { jobId }) => {
      if (!simulate) fail('Hanya tersedia di mode contoh.', 403)
      const o = state.operators.find((x) => !x.on && x.jobId === jobOf(jobId).id) || fail('Tidak ada operator pengganti di data contoh.', 409)
      assign([{ jobId, nik: o.nik, name: o.name, shift: o.shift }])
      return o.name
    }],
    saveUser: ['atur', (u, { id, name, role, areas, username, off }) => {
      const was = id && (state.users.find((x) => x.id === id) || fail('Pengguna tidak ditemukan.', 404))
      const v = { ...(was || { id: uid('u') }), name: text(name, 'Nama', 80), role: oneOf(role, ROLES, 'Peran'), areas: areas == null ? null : ids(areas, state.areas, 'Area'), off: !!off }
      if (username !== undefined) {
        v.username = text(username, 'Nama masuk', 40, 3).toLowerCase()
        if (!/^[a-z0-9._-]+$/.test(v.username)) fail('Nama masuk hanya boleh huruf, angka, titik, dan garis.')
        if (state.users.some((x) => x.username === v.username && x.id !== v.id)) fail('Nama masuk ini sudah dipakai.', 409)
      }
      const users = upsert(state.users, v)
      if (!users.some((x) => x.role === 'Admin' && !x.off)) fail('Harus ada minimal satu Admin yang aktif.', 409)
      set(() => ({ users }))
      return v.id
    }],
    saveRules: ['atur', (u, r) => {
      const v = { ...state.rules, minSec: num(r.minSec, 'Waktu minimal', 0.1, 600), margin: num(r.margin, 'Kelonggaran area', 0, 50), hidden: oneOf(r.hidden, ['cek', 'ng'], 'Pilihan'), remindMin: num(r.remindMin, 'Waktu pengingat', 1, 1440), escalateMin: num(r.escalateMin, 'Waktu naik ke SH', 1, 1440), leaveSec: num(r.leaveSec, 'Jeda keluar area', 0.1, 60), skipSec: num(r.skipSec, 'Jeda langkah terlewat', 0.1, 60), stallSec: num(r.stallSec ?? state.rules.stallSec, 'Batas siklus terhenti', 10, 3600) }
      if (v.escalateMin <= v.remindMin) fail('Waktu naik ke SH harus lebih lama dari waktu pengingat GL.')
      set(() => ({ rules: v }))
    }],
    setTrial: ['atur', (u, { jobId, model, used }) => { jobOf(jobId); oneOf(model, state.models, 'Model kendaraan'); set((s) => ({ trial: { ...s.trial, [`${jobId}|${model}`]: used ? 'dipakai' : 'uji' } })) }],
    readNotifs: ['lihat', (u, { id }) => set((s) => ({ notifs: s.notifs.map((n) => (!n.read && (!id || n.id === id) && sees(u, n.jobId) ? { ...n, read: true } : n)) }))],
  }
  function act(user, name, args = {}) {
    const a = Object.hasOwn(ACTIONS, name) && ACTIONS[name]
    if (!a) fail('Tindakan tidak dikenal.', 404)
    if (!can(user, a[0])) fail('Peran kamu tidak boleh melakukan ini.', 403)
    const x = args && typeof args === 'object' ? args : {}
    // data di luar area pengguna dianggap tidak ada
    const jobId = x.jobId || (x.cycleId && findCycle(state, x.cycleId)?.jobId) || (x.id && [...state.masters, ...state.versions].find((m) => m.id === x.id)?.jobId)
    if (!sees(user, jobId)) fail('Job ini di luar area kamu.', 403)
    return a[1](user, x)
  }

  /** Perangkat kamera mulai atau berhenti mengirim gambar. */
  const setOn = (id, on) => { const c = state.cameras.find((x) => x.id === id); if (c && c.on !== on) setCam(id, { on }) }
  /** Kamera bergeser dari foto acuan. Hanya pemberitahuan, penilaian tetap jalan. */
  function setShift(id, moved) {
    const c = state.cameras.find((x) => x.id === id)
    if (!c || !!c.moved === moved) return
    setCam(id, { moved })
    if (moved) set((s) => ({ notifs: addNotif(s, { kind: 'off', jobId: c.jobId, title: `${c.name} bergeser`, text: 'Gambar tidak lagi sama dengan foto acuan. Luruskan kamera supaya area kerja tetap tepat.', to: `/posisi/${id}` }) }))
  }
  return { setOn, setShift, get: () => state, live, act, advance, ingest, assign, receive, checkReminders, upMaster, touchUser: (id) => set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, last: Date.now() } : u)) })), reset(s) { for (const k in live) delete live[k]; for (const k in trackers) delete trackers[k]; state = migrate({ ...s, pending: {} }, simulate) }, addDetector: (d) => { const id = uid('ai'); set((s) => ({ detectors: [...s.detectors, { id, at: Date.now(), ...d }] })); return id }, sees }
}
