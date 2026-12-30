// Data contoh. Semua nama orang karangan. Langkah kerja dan target menunggu SOP asli.
import { DEFAULT_RULES, judgeStep } from './logic.js'

export const MODELS = ['Fortuner', 'Veloz', 'Innova Zenix']
const step = (name, target, hand = 'both') => ({ name, target, hand })

export const JOBS = [
  { id: 'panoramic', name: 'Pasang kaca panoramic', area: 'Trim 2', steps: [step('Bersihkan bibir atap', 8), step('Oles primer', 10, 'right'), step('Ambil kaca', 8), step('Posisikan kaca', 10), step('Tekan sisi depan', 5), step('Tekan sisi belakang', 5), step('Cek celah kaca', 6, 'right'), step('Lepas alat angkat', 4)] },
  { id: 'depan', name: 'Pasang kaca depan', area: 'Trim 1', steps: [step('Bersihkan rangka', 7), step('Oles primer', 9, 'right'), step('Ambil kaca', 7), step('Posisikan kaca', 9), step('Tekan kaca', 6), step('Cek celah kaca', 5, 'right')] },
  { id: 'belakang', name: 'Pasang kaca belakang', area: 'Trim 1', steps: [step('Bersihkan rangka', 7), step('Oles primer', 8, 'right'), step('Ambil kaca', 7), step('Posisikan kaca', 8), step('Tekan kaca', 6), step('Cek celah kaca', 5, 'right')] },
  { id: 'samping', name: 'Pasang kaca samping', area: 'Trim 2', steps: [step('Ambil kaca', 5), step('Posisikan kaca', 7), step('Pasang klip', 6), step('Tekan kaca', 5), step('Cek celah kaca', 4, 'right')] },
  { id: 'seatbelt', name: 'Seat Belt LH', area: 'Trim 3', steps: [step('Ambil seat belt', 4), step('Pasang braket atas', 6), step('Pasang baut atas', 7, 'right'), step('Pasang braket bawah', 6), step('Pasang baut bawah', 7, 'right'), step('Kencangkan baut', 8, 'right'), step('Tarik sabuk', 4), step('Cek pengunci', 4, 'any')] },
]

const AREAS = [
  { x: 0.22, y: 0.4, w: 0.36, h: 0.2 }, { x: 0.22, y: 0.36, w: 0.34, h: 0.18 }, { x: 0.22, y: 0.34, w: 0.6, h: 0.32 }, { x: 0.22, y: 0.36, w: 0.68, h: 0.38 },
  { x: 0.23, y: 0.38, w: 0.4, h: 0.34 }, { x: 0.24, y: 0.36, w: 0.62, h: 0.26 }, { x: 0.23, y: 0.37, w: 0.64, h: 0.34 }, { x: 0.22, y: 0.3, w: 0.6, h: 0.3 },
]

function rng(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeSegs(steps, dur, areas = true) {
  const total = steps.reduce((a, s) => a + s.target, 0)
  let t = 0
  return steps.map((s, i) => {
    const e = i === steps.length - 1 ? dur : +(t + (s.target / total) * dur).toFixed(1)
    const g = { s: +t.toFixed(1), e, hand: s.hand, minSec: 0.5, target: s.target, area: areas ? AREAS[i % AREAS.length] : null }
    t = e
    return g
  })
}

const total = (job) => job.steps.reduce((a, s) => a + s.target, 0)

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

function seedCycles(job, model, operatorId, count, now, special, seed) {
  const r = rng(seed)
  const segs = makeSegs(job.steps, total(job))
  const out = []
  for (let no = 1; no <= count; no++) {
    const end = now - (count - no) * 60000 - 9000
    const sp = special[no]
    const steps = job.steps.map((s, i) => {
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
    out.push({ id: `${job.id}-${no}`, no, jobId: job.id, model, operatorId, start: end - (work + idle) * 1000, end, work, idle, dur: work + idle, steps })
  }
  return out
}

export function seed(now = Date.now()) {
  const job = (id) => JOBS.find((j) => j.id === id)
  const D = 86400000
  const mk = (id, jobId, model, status, extra = {}) => {
    const j = job(jobId)
    const dur = +(total(j) * 0.95).toFixed(1)
    return { id, jobId, model, status, dur, by: 'Arif Setiawan', at: now - D, segs: makeSegs(j.steps, dur), note: '', ...extra }
  }
  const draft = mk('m7', 'panoramic', 'Innova Zenix', 'draft', { at: now - 7200000 })
  draft.segs = draft.segs.map((g, i) => (i < 4 ? g : { ...g, s: null, e: null, area: null }))
  const ap = { approvedBy: 'Sinta Maharani', approvedAt: now - D + 3600000 }
  const cycles = [
    ...seedCycles(job('panoramic'), 'Fortuner', 'o1', 142, now, {
      17: { step: 6, kind: 'ng', decision: 'ng', closed: { cause: 'Operator baru belum hafal urutan', action: 'Celah kaca dicek ulang, operator dilatih lagi' } },
      58: { step: 1, kind: 'ng', decision: 'ng', closed: { cause: 'Botol primer habis', action: 'Primer dioles ulang, stok ditambah' } },
      103: { step: 6, kind: 'skip', decision: 'ng', closed: { cause: 'Terburu-buru karena part terlambat', action: 'Celah kaca dicek sebelum unit lanjut' } },
      112: { step: 2, kind: 'cek', decision: 'ok' },
      122: { step: 3, kind: 'cek' },
      139: { step: 6, kind: 'ng' },
    }, 7),
    ...seedCycles(job('depan'), 'Fortuner', 'o2', 96, now, { 88: { step: 1, kind: 'skip', decision: 'ng', closed: { cause: 'Primer dilewati', action: 'Primer dioles ulang' } } }, 11),
    ...seedCycles(job('belakang'), 'Fortuner', 'o3', 118, now, {}, 13),
  ]
  const queue = cycles.flatMap((c) => c.steps.map((s, i) => ({ c, s, i }))).filter((x) => x.s.res !== 'ok' && !x.s.decision)
  return {
    v: 1,
    rules: DEFAULT_RULES,
    jobs: JOBS,
    models: MODELS,
    cameras: [
      { jobId: 'panoramic', on: true, url: 'rtsp://alamat-kamera/panoramic', ref: { at: now - D, by: 'Mira Anggraini' }, since: now - D },
      { jobId: 'depan', on: true, url: 'rtsp://alamat-kamera/depan', ref: { at: now - 3 * D, by: 'Mira Anggraini' }, since: now - D },
      { jobId: 'belakang', on: true, url: 'rtsp://alamat-kamera/belakang', ref: { at: now - 3 * D, by: 'Mira Anggraini' }, since: now - D },
      { jobId: 'samping', on: false, url: 'rtsp://alamat-kamera/samping', ref: { at: now - 4 * D, by: 'Mira Anggraini' }, since: now - 6 * 3600000 },
    ],
    masters: [
      mk('m1', 'panoramic', 'Fortuner', 'approved', ap), mk('m2', 'panoramic', 'Veloz', 'review', { at: now - 5400000 }),
      mk('m3', 'depan', 'Fortuner', 'approved', ap), mk('m4', 'belakang', 'Fortuner', 'approved', ap), mk('m5', 'samping', 'Fortuner', 'approved', ap), draft,
    ],
    cycles,
    trial: { 'belakang|Fortuner': 'dipakai' },
    // contoh isi Henkaten Board, diganti data asli setelah tersambung
    henkaten: { at: now - 3 * 3600000, changes: [{ id: 'g1', at: now - 3 * 3600000, jobId: 'panoramic', from: 'Fajar Nugraha', to: 'Raka Wijaya' }, { id: 'g2', at: now - 3 * 3600000, jobId: 'depan', from: 'Bagas Hidayat', to: 'Dimas Prakoso' }] },
    operators: [
      { id: 'o1', nik: '100234', name: 'Raka Wijaya', shift: 'Pagi', jobId: 'panoramic', on: true, since: now - 3 * 3600000 },
      { id: 'o2', nik: '100241', name: 'Dimas Prakoso', shift: 'Pagi', jobId: 'depan', on: true, since: now - 3 * 3600000 },
      { id: 'o3', nik: '100252', name: 'Yoga Saputra', shift: 'Pagi', jobId: 'belakang', on: true, since: now - 3 * 3600000 },
      { id: 'o4', nik: '100260', name: 'Fajar Nugraha', shift: 'Malam', jobId: 'panoramic', on: false },
      { id: 'o5', nik: '100267', name: 'Bagas Hidayat', shift: 'Malam', jobId: 'depan', on: false },
    ],
    users: [
      { id: 'u1', username: 'sinta', name: 'Sinta Maharani', role: 'GL', area: 'Trim 2', last: now - 3600000 },
      { id: 'u2', username: 'hendra', name: 'Hendra Kusuma', role: 'SH', area: 'Semua area', last: now - 7200000 },
      { id: 'u3', username: 'mira', name: 'Mira Anggraini', role: 'Admin', area: 'Semua area', last: now - D },
      { id: 'u4', username: 'arif', name: 'Arif Setiawan', role: 'GL', area: 'Trim 1', last: now - D },
      { id: 'u5', username: 'lina', name: 'Lina Permata', role: 'Pemantau', area: 'Semua area', last: now - 2 * D },
    ],
    notifs: [
      ...queue.map(({ c, s, i }) => ({ id: `n-${c.id}-${i}`, kind: s.res, title: `Langkah ${i + 1} siklus ${c.no} ${s.res === 'ng' ? 'dinilai NG' : 'perlu dicek'}`, text: `${job(c.jobId).name}. ${s.reason}`, at: c.end, to: `/keputusan/${c.id}/${i}`, read: false })),
      { id: 'n-cam', kind: 'off', title: 'Kamera Pasang kaca samping mati', text: 'Periksa kabel jaringan dan daya kamera.', at: now - 6 * 3600000, to: '/posisi/samping', read: false },
      { id: 'n-rev', kind: 'cek', title: 'Master Pasang kaca panoramic, Veloz menunggu persetujuan', text: 'Dibuat oleh Arif Setiawan.', at: now - 5400000, to: '/review/m2', read: false },
      { id: 'n-ok', kind: 'ok', title: 'Master Pasang kaca panoramic, Fortuner disetujui', text: 'Disetujui oleh Sinta Maharani.', at: now - D + 3600000, to: '/review/m1', read: true },
    ].sort((a, b) => b.at - a.at),
    remind: {},
    select: { panoramic: 'Fortuner', depan: 'Fortuner', belakang: 'Fortuner', samping: 'Fortuner', seatbelt: 'Fortuner' },
    counter: { panoramic: 142, depan: 96, belakang: 118, samping: 0, seatbelt: 0 },
    userId: null,
  }
}

/** Isi awal server tanpa data contoh: job dan aturan ada, sisanya diisi lewat aplikasi. */
export const emptySeed = () => ({
  v: 1, rules: DEFAULT_RULES, jobs: JOBS, models: MODELS, cameras: [], masters: [], cycles: [], trial: {}, operators: [], henkaten: { at: null, changes: [] }, users: [], notifs: [], remind: {}, counter: {},
  select: Object.fromEntries(JOBS.map((j) => [j.id, MODELS[0]])),
})
