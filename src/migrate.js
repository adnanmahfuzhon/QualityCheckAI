// Melengkapi data versi lama supaya tetap terbuka di versi baru. Dijalankan setiap data dimuat, aman diulang.
import { DEFAULT_RULES } from './logic.js'
import { LABELS, demoUnits } from './data.js'

export function migrate(s0, simulate = false) {
  const s = { ...s0, versions: s0.versions || [], pending: s0.pending || {}, rules: { ...DEFAULT_RULES, ...s0.rules }, labels: s0.labels || LABELS, marks: s0.marks || [] }
  s.henkaten = s.henkaten || { at: simulate ? Date.now() : null, changes: [] }

  // urutan kerja per model kendaraan, dengan versi
  s.jobs = s.jobs.map((j) => ({ ...j, steps: Array.isArray(j.steps) ? Object.fromEntries(s.models.map((m) => [m, j.steps])) : j.steps, ver: j.ver || {}, plantId: j.plantId || 'p2' }))
  // takt time berlaku per plant: waktu satu mobil selesai di assembly
  s.plants = s.plants || [{ id: 'p2', name: 'Plant 2', takt: 144 }]
  s.manifest = s.manifest || (simulate ? { at: Date.now(), units: demoUnits(Math.max(0, ...Object.values(s.counter)) + 1, 40) } : { at: null, units: [] })
  s.pos = s.pos || {}
  if (simulate && !s0.manifest && s0.select) s.select = Object.fromEntries(s.jobs.map((j) => [j.id, 'auto']))
  for (const j of s.jobs) for (const [model, steps] of Object.entries(j.steps)) {
    if (j.ver[model] || !steps.length) continue
    const id = `v-${j.id}-${s.models.indexOf(model)}`, at = Math.min(Date.now(), ...s.masters.filter((m) => m.jobId === j.id && m.model === model).map((m) => m.at))
    s.versions = [...s.versions, { id, jobId: j.id, model, no: 1, name: 'Urutan kerja awal', steps, by: 'Data awal', at, from: at, to: null }]
    s.jobs = s.jobs.map((x) => (x.id === j.id ? { ...x, ver: { ...x.ver, [model]: id } } : x))
  }
  s.masters = s.masters.map((m) => (m.ver || m.status === 'archived' || m.status === 'latih' ? m : { ...m, ver: s.jobs.find((j) => j.id === m.jobId)?.ver[m.model] }))

  // model AI: dulu hanya satu yang bisa dipasang
  s.detectors = s.detectors || (s.detector ? [{ id: 'lama', ...s.detector }] : [])
  delete s.detector
  s.cameras = s.cameras.map((c, i) => (c.id ? c : { id: `c${i + 1}`, name: `Kamera ${s.jobs.find((j) => j.id === c.jobId)?.name || i + 1}`, aiId: s.detectors[0]?.id || 'bawaan', ...c }))

  // area menjadi daftar job
  if (!s.areas) {
    const names = [...new Set(s.jobs.map((j) => j.area).filter(Boolean))]
    s.areas = names.map((name, i) => ({ id: `a${i + 1}`, name, jobIds: s.jobs.filter((j) => j.area === name).map((j) => j.id) }))
  }
  s.jobs = s.jobs.map(({ area, ...j }) => j)
  s.users = s.users.map(({ area, ...u }) => {
    if (u.role === 'Stasiun') u.role = 'Pemantau'
    if (u.areas !== undefined) return u
    const a = s.areas.find((x) => x.name === area)
    // area yang tidak dikenal tidak membuka semua data, kecuali di mode contoh
    return { ...u, areas: u.role === 'Admin' || area === 'Semua area' || (!a && simulate) ? null : a ? [a.id] : [] }
  })
  s.notifs = s.notifs.map((n) => (n.jobId !== undefined ? n : { ...n, jobId: s.jobs.length === 1 ? s.jobs[0].id : null }))
  return s
}
