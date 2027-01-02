// Data awal. Urutan kerja job pilot asli (work.js). Nama orang, siklus, dan keputusan semuanya karangan.
import { DEFAULT_RULES, judgeStep, stepsOf } from './logic.js'
import { AVANZA, YARIS_CROSS } from './work.js'

/** Nama kotak untuk data latih. Urutannya jadi nomor kelas, jadi label baru selalu ditambah di belakang. */
export const LABELS = ['Tangan kiri', 'Tangan kanan', 'Operator', 'Panoramic roof', 'Alat angkat', 'Badan mobil', 'Botol', 'Quarter window glass', 'Glass primer', 'DAM seal', 'Jig', 'Meja prepare'].map((name, i) => ({ id: `l${i + 1}`, name }))

export const MODELS = ['Avanza', 'Yaris Cross']

/** Job pilot. Urutan kerja tiap model bisa diganti lewat Anotasi dan master, Impor urutan kerja. */
export const JOBS = [{ id: 'panoramic', name: 'Prepare Glass', area: 'Trim 2', steps: { Avanza: AVANZA, 'Yaris Cross': YARIS_CROSS } }]

const AREAS = [
  { x: 0.22, y: 0.4, w: 0.36, h: 0.2 }, { x: 0.22, y: 0.36, w: 0.34, h: 0.18 }, { x: 0.22, y: 0.34, w: 0.6, h: 0.32 }, { x: 0.22, y: 0.36, w: 0.68, h: 0.38 },
  { x: 0.23, y: 0.38, w: 0.4, h: 0.34 }, { x: 0.24, y: 0.36, w: 0.62, h: 0.26 }, { x: 0.23, y: 0.37, w: 0.64, h: 0.34 }, { x: 0.22, y: 0.3, w: 0.6, h: 0.3 },
]

/** Isi manifest contoh: urutan model acak, nomor dan VIN karangan. */
const FIXED = { 17: 0, 58: 0, 103: 1, 112: 1, 122: 1, 139: 1, 143: 1, 144: 0 }
export const demoUnits = (from, count) => Array.from({ length: count }, (_, i) => {
  const no = from + i, r = rng(no * 7919)(), seq = String(no).padStart(4, '0')
  return { id: `u${no}`, seq, suffix: r < 0.5 ? 'A1' : 'B2', vin: `CONTOH${String(100000 + no)}`, model: MODELS[FIXED[no] ?? (r < 0.45 ? 0 : 1)] }
})

function rng(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Langkah yang sangat singkat tidak bisa menuntut tangan 0,5 detik di area. */
export const minSecOf = (s, min = DEFAULT_RULES.minSec) => Math.min(min, +(s.target / 2).toFixed(2))

export function makeSegs(steps, dur, areas = true) {
  const total = steps.reduce((a, s) => a + s.target, 0)
  let t = 0
  return steps.map((s, i) => {
    const e = i === steps.length - 1 ? dur : +(t + (s.target / total) * dur).toFixed(1)
    const g = { s: +t.toFixed(1), e, hand: s.hand, minSec: minSecOf(s), target: s.target, area: areas ? AREAS[i % AREAS.length] : null }
    t = e
    return g
  })
}

const total = (steps) => steps.reduce((a, s) => a + s.target, 0)

/** Pengamatan tiruan untuk satu langkah. kind memaksa hasil tertentu. */
export function fakeObs(dur, hand, kind, r = Math.random) {
  const full = Math.max(0.6, dur * (0.55 + r() * 0.35))
  const obs = { left: full, right: full, hiddenLeft: 0, hiddenRight: 0 }
  const h = hand === 'right' ? 'right' : hand === 'left' ? 'left' : r() < 0.5 ? 'left' : 'right'
  const H = h === 'left' ? 'hiddenLeft' : 'hiddenRight'
  if (kind === 'cek') { obs[h] = 0; obs[H] = +(1 + r()).toFixed(1); if (hand === 'any') obs[h === 'left' ? 'right' : 'left'] = 0 }
  if (kind === 'ng') { obs[h] = +(r() * 0.4).toFixed(1); if (hand === 'any') { obs.left = obs.right = 0.2 } }
  if (kind === 'skip') obs.skipped = true
  return obs
}

function seedCycles(job, modelOf, operatorId, count, now, special, seed) {
  const r = rng(seed)
  const out = []
  for (let no = 1; no <= count; no++) {
    const end = now - (count - no) * 144000 - 9000
    const sp = special[no], model = modelOf(no), work0 = stepsOf(job, model), segs = makeSegs(work0, total(work0))
    const steps = work0.map((s, i) => {
      const dur = +(s.target * (0.86 + r() * 0.16)).toFixed(1)
      const kind = sp && sp.step === i ? sp.kind : 'ok'
      const j = judgeStep(fakeObs(dur, segs[i].hand, kind, r), segs[i].hand, DEFAULT_RULES)
      const o = { name: s.name, target: s.target, dur, ...j, at: end - 20000 }
      if (sp && sp.step === i && sp.decision) o.decision = { res: sp.decision, by: 'Sinta Maharani', at: end + 120000, note: '' }
      if (sp && sp.step === i && sp.closed) o.closed = { ...sp.closed, by: 'Sinta Maharani', at: end + 300000 }
      return o
    })
    const work = steps.reduce((a, s) => a + s.dur, 0)
    const idle = +(r() * 3).toFixed(1)
    out.push({ id: `${job.id}-${no}`, no, jobId: job.id, model, operatorId, start: end - (work + idle) * 1000, end, work, idle, dur: work + idle, takt: 144, unit: demoUnits(no, 1)[0], steps })
  }
  return out
}

export function seed(now = Date.now()) {
  const job = (id) => JOBS.find((j) => j.id === id)
  const D = 86400000
  const mk = (id, jobId, model, status, extra = {}) => {
    const l = stepsOf(job(jobId), model)
    const dur = +(total(l) * 0.95).toFixed(1)
    return { id, jobId, model, status, dur, by: 'Arif Setiawan', at: now - D, segs: makeSegs(l, dur), note: '', ...extra }
  }
  const draft = mk('m7', 'panoramic', 'Yaris Cross', 'draft', { at: now - 7200000 })
  draft.segs = draft.segs.map((g, i) => (i < 4 ? g : { ...g, s: null, e: null, area: null }))
  const ap = { approvedBy: 'Sinta Maharani', approvedAt: now - D + 3600000 }
  const cycles = [
    ...seedCycles(job('panoramic'), (no) => demoUnits(no, 1)[0].model, 'o1', 142, now, {
      17: { step: 23, kind: 'ng', decision: 'ng', closed: { cause: 'Operator baru belum hafal urutan', action: 'Glass primer dicek ulang, operator dilatih lagi' } },
      58: { step: 21, kind: 'ng', decision: 'ng', closed: { cause: 'Botol primer habis', action: 'Primer dioles ulang, stok ditambah' } },
      103: { step: 7, kind: 'skip', decision: 'ng', closed: { cause: 'Terburu-buru karena part terlambat', action: 'Glass primer dicek sebelum unit lanjut' } },
      112: { step: 2, kind: 'cek', decision: 'ok' },
      122: { step: 3, kind: 'cek' },
      139: { step: 6, kind: 'ng' },
    }, 7),
  ]
  const queue = cycles.flatMap((c) => c.steps.map((s, i) => ({ c, s, i }))).filter((x) => x.s.res !== 'ok' && !x.s.decision)
  return {
    v: 1,
    rules: DEFAULT_RULES,
    jobs: JOBS,
    models: MODELS,
    cameras: [
      { jobId: 'panoramic', on: true, url: 'rtsp://alamat-kamera/panoramic', ref: { at: now - D, by: 'Mira Anggraini' }, since: now - D },
    ],
    masters: [
      mk('m1', 'panoramic', 'Yaris Cross', 'approved', ap), mk('m2', 'panoramic', 'Avanza', 'approved', ap), mk('m3', 'panoramic', 'Avanza', 'review', { at: now - 5400000 }), draft,
    ],
    labels: LABELS,
    marks: [{ id: 'm1@0', masterId: 'm1', t: 0, by: 'Arif Setiawan', at: now - D, boxes: [['l3', 0.23, 0.06, 0.29, 0.48], ['l2', 0.255, 0.42, 0.06, 0.1], ['l1', 0.455, 0.34, 0.07, 0.11], ['l4', 0.24, 0.34, 0.63, 0.34], ['l5', 0.61, 0, 0.15, 0.33]].map(([label, x, y, w, h]) => ({ label, x, y, w, h })) }],
    cycles,
    trial: {},
    // contoh isi Henkaten Board, diganti data asli setelah tersambung
    henkaten: { at: now - 6 * 3600000, changes: [{ id: 'g1', at: now - 6 * 3600000, jobId: 'panoramic', from: 'Fajar Nugraha', to: 'Raka Wijaya' }] },
    operators: [
      { id: 'o1', nik: '100234', name: 'Raka Wijaya', shift: 'Pagi', jobId: 'panoramic', on: true, since: now - 6 * 3600000 },
      { id: 'o4', nik: '100260', name: 'Fajar Nugraha', shift: 'Malam', jobId: 'panoramic', on: false },
    ],
    users: [
      { id: 'u1', username: 'sinta', name: 'Sinta Maharani', role: 'GL', area: 'Trim 2', last: now - 3600000 },
      { id: 'u2', username: 'hendra', name: 'Hendra Kusuma', role: 'SH', area: 'Semua area', last: now - 7200000 },
      { id: 'u3', username: 'mira', name: 'Mira Anggraini', role: 'Admin', area: 'Semua area', last: now - D },
      { id: 'u4', username: 'arif', name: 'Arif Setiawan', role: 'GL', area: 'Trim 2', last: now - D },
      { id: 'u5', username: 'lina', name: 'Lina Permata', role: 'Pemantau', area: 'Semua area', last: now - 2 * D },
    ],
    notifs: [
      ...queue.map(({ c, s, i }) => ({ id: `n-${c.id}-${i}`, kind: s.res, title: `Langkah ${i + 1} siklus ${c.no} ${s.res === 'ng' ? 'dinilai NG' : 'perlu dicek'}`, text: `${job(c.jobId).name}. ${s.reason}`, at: c.end, jobId: c.jobId, to: `/keputusan/${c.id}/${i}`, read: false })),
      { id: 'n-rev', kind: 'cek', title: 'Master Prepare Glass, Avanza menunggu persetujuan', text: 'Dibuat oleh Arif Setiawan.', at: now - 5400000, jobId: 'panoramic', to: '/review/m3', read: false },
      { id: 'n-ok', kind: 'ok', title: 'Master Prepare Glass, Yaris Cross disetujui', text: 'Disetujui oleh Sinta Maharani.', at: now - D + 3600000, jobId: 'panoramic', to: '/review/m1', read: true },
    ].sort((a, b) => b.at - a.at),
    remind: {},
    select: { panoramic: 'auto' },
    manifest: { at: now - 6 * 3600000, units: demoUnits(143, 40) }, pos: {},
    counter: { panoramic: 142 },
    userId: null,
  }
}

/** Isi awal server tanpa data contoh: job dan aturan ada, sisanya diisi lewat aplikasi. */
export const emptySeed = () => ({
  v: 1, rules: DEFAULT_RULES, jobs: JOBS, models: MODELS, cameras: [], masters: [], labels: LABELS, marks: [], cycles: [], trial: {}, operators: [], henkaten: { at: null, changes: [] }, users: [], notifs: [], remind: {}, counter: {},
  select: Object.fromEntries(JOBS.map((j) => [j.id, 'auto'])),
})

/** Isi awal versi tanpa server: satu perangkat dipakai bergantian, jadi pengguna dipilih tanpa kata sandi. */
export const localSeed = () => ({ ...emptySeed(), users: [['u3', 'Admin', 'Admin'], ['u1', 'Group Leader', 'GL'], ['u2', 'Section Head', 'SH'], ['u5', 'Pemantau', 'Pemantau']].map(([id, name, role]) => ({ id, username: role.toLowerCase(), name, role, areas: null, last: null })) })
