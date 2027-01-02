// Aturan bisnis QualityCheckAI. Tidak bergantung pada tampilan supaya mudah diuji.

export const RES = { ok: 'OK', cek: 'Perlu dicek', ng: 'NG' }
export const HANDS = { both: 'Kedua tangan', left: 'Tangan kiri', right: 'Tangan kanan', any: 'Salah satu tangan' }

export const DEFAULT_RULES = {
  minSec: 0.5, // waktu minimal tangan di area kerja
  margin: 5, // kelonggaran area kerja, persen
  hidden: 'cek', // hasil kalau tangan tidak terlihat
  stallSec: 60, // tanpa kemajuan selama ini, siklus dianggap berhenti
  overTime: 'catat', // lewat target waktu hanya dicatat, bukan NG
  remindMin: 15, // GL diingatkan
  escalateMin: 30, // naik ke SH
  leaveSec: 1, // tangan keluar area selama ini berarti langkah selesai
  skipSec: 1.5, // langkah sesudahnya terdeteksi selama ini berarti langkah di antaranya terlewat
}

export const RIGHTS = {
  lihat: { label: 'Melihat live dan riwayat', roles: ['Admin', 'SH', 'GL', 'Pemantau'] },
  putuskan: { label: 'Memutuskan hasil dan menutup NG', roles: ['SH', 'GL'] },
  anotasi: { label: 'Merekam dan membuat anotasi', roles: ['Admin', 'SH', 'GL'] },
  setujui: { label: 'Menyetujui master', roles: ['SH', 'GL'] },
  atur: { label: 'Mengatur kamera, model AI, dan pengguna', roles: ['Admin'] },
}
export const ROLES = ['Admin', 'SH', 'GL', 'Pemantau']
/** Menu yang terbuka untuk tiap peran. */
export const MENUS = {
  live: ROLES, kamera: ['Admin', 'SH', 'GL'], keputusan: ['SH', 'GL'], notifikasi: ['Admin', 'SH', 'GL'], riwayat: ROLES,
  master: ['Admin', 'SH', 'GL'], posisi: ['Admin'], model: ['Admin'], operator: ['Admin', 'SH', 'GL'], pengguna: ['Admin'],
}
export const opens = (user, menu) => !!user && MENUS[menu].includes(user.role)
/** Job yang boleh dilihat pengguna. null berarti semua. Admin mengatur semua area, jadi selalu semua. */
export const jobsOf = (user, areas) => (!user || user.role === 'Admin' || !user.areas ? null : new Set(areas.filter((a) => user.areas.includes(a.id)).flatMap((a) => a.jobIds)))
/** Menyaring data (atau potongan perubahannya) sesuai area pengguna. full dipakai mencari pemilik kotak objek. */
export function scope(user, d, full = d) {
  const ok = jobsOf(user, full.areas)
  if (!ok) return d
  const o = { ...d }, mine = (x) => ok.has(x.jobId)
  for (const k of ['cameras', 'masters', 'cycles', 'operators', 'versions']) if (o[k]) o[k] = o[k].filter(mine)
  if (o.jobs) o.jobs = o.jobs.filter((j) => ok.has(j.id))
  if (o.notifs) o.notifs = o.notifs.filter((n) => !n.jobId || mine(n))
  if (o.marks) { const own = new Set(full.masters.filter(mine).map((m) => m.id)); o.marks = o.marks.filter((m) => own.has(m.masterId)) }
  if (o.pending) o.pending = Object.fromEntries(Object.entries(o.pending).filter(([, c]) => mine(c)))
  if (o.henkaten) o.henkaten = { ...o.henkaten, changes: o.henkaten.changes.filter(mine) }
  return o
}
export const can = (user, right) => !!user && !user.off && RIGHTS[right].roles.includes(user.role)

export const dtk = (n) => n.toFixed(1).replace('.', ',')

/** Titik {x,y} (0..1) ada di dalam area {x,y,w,h}, dengan kelonggaran dalam persen. */
export function inArea(p, area, margin = 0) {
  const mx = (area.w * margin) / 100
  const my = (area.h * margin) / 100
  return p.x >= area.x - mx && p.x <= area.x + area.w + mx && p.y >= area.y - my && p.y <= area.y + area.h + my
}

/**
 * Nilai satu langkah.
 * obs: { skipped, left, right, hiddenLeft, hiddenRight } dalam detik.
 */
export function judgeStep(obs, hand, rules = DEFAULT_RULES, minSec = rules.minSec) {
  if (obs.skipped) return { res: 'ng', skip: true, reason: 'Langkah ini tidak terlihat dikerjakan, urutan kerja tidak sesuai.' }
  const enough = { left: obs.left >= minSec, right: obs.right >= minSec }
  const name = { left: 'Tangan kiri', right: 'Tangan kanan' }
  const need = hand === 'both' ? ['left', 'right'] : hand === 'any' ? ['left', 'right'] : [hand]
  const pass = hand === 'any' ? need.some((h) => enough[h]) : need.every((h) => enough[h])
  if (pass) return { res: 'ok', reason: '' }
  const failed = need.filter((h) => !enough[h])
  const hiddenSec = { left: obs.hiddenLeft || 0, right: obs.hiddenRight || 0 }
  // Hanya ragu kalau semua tangan yang kurang memang tidak terlihat cukup lama untuk mengubah hasil.
  const unsure = (hand === 'any' ? failed.some : failed.every).call(failed, (h) => obs[h] + hiddenSec[h] >= minSec)
  if (unsure) {
    const h = failed.find((x) => hiddenSec[x] > 0)
    return { res: rules.hidden, reason: `${name[h]} tidak terlihat selama ${dtk(hiddenSec[h])} detik.` }
  }
  const h = failed.find((x) => obs[x] + hiddenSec[x] < minSec)
  const who = hand === 'any' ? 'Tangan' : name[h]
  return { res: 'ng', reason: `${who} ${obs[h] < 0.05 ? 'tidak masuk' : `hanya ${dtk(obs[h])} detik di`} area kerja. Minimalnya ${dtk(minSec)} detik.` }
}

/** Hasil akhir langkah: keputusan GL menang atas hasil AI. */
export const finalRes = (s) => s.decision?.res || s.res
/** Jenis langkah yang menunggu keputusan. */
export const KINDS = { cek: 'AI ragu', ng: 'AI menilai NG', skip: 'Langkah terlewat' }
export const kindOf = (s) => (s.res === 'cek' ? 'cek' : s.skip || /^Langkah terlewat/.test(s.reason) ? 'skip' : 'ng')
/** Cycle time dibanding takt time. Terpisah dari hasil kualitas. */
export const ctJudge = (dur, takt) => (!takt ? null : dur <= takt ? 'ok' : 'ng')
export const needsDecision = (s) => !!s.res && s.res !== 'ok' && !s.decision
export const isOpenNg = (s) => s.decision?.res === 'ng' && !s.closed

/** Siklus OK hanya kalau semua langkahnya OK. */
export function cycleResult(steps) {
  const r = steps.map(finalRes)
  return r.includes('ng') ? 'ng' : r.includes('cek') ? 'cek' : 'ok'
}

/** Tahap pengingat keputusan GL: 0 baru, 1 GL diingatkan, 2 naik ke SH. Tidak pernah otomatis OK. */
export function escalation(at, now, rules = DEFAULT_RULES) {
  const m = (now - at) / 60000
  return m >= rules.escalateMin ? 2 : m >= rules.remindMin ? 1 : 0
}

/** Satu master aktif untuk setiap job dan model kendaraan. */
export const activeMaster = (masters, jobId, model) =>
  masters.find((m) => m.jobId === jobId && m.model === model && m.status === 'approved')

/** Urutan kerja bisa berbeda untuk setiap model kendaraan. */
export const stepsOf = (job, model) => job.steps[model] || []
/** Master lama menyimpan urutan kerja yang berlaku saat direkam. */
export const masterSteps = (job, m) => m.steps || stepsOf(job, m.model)

export const taktOf = (s, jobId) => s.plants.find((p) => p.id === s.jobs.find((j) => j.id === jobId)?.plantId)?.takt || null
/** Unit berikutnya untuk satu job menurut manifest produksi. */
export function nextUnit(s, jobId) {
  const plantId = s.jobs.find((j) => j.id === jobId)?.plantId, l = s.manifest.units.filter((u) => !u.plantId || u.plantId === plantId)
  return l[l.findIndex((u) => u.id === s.pos[jobId]) + 1] || null
}
/** Model kendaraan untuk siklus berikutnya: dari manifest, atau pilihan manual. */
export const modelNow = (s, jobId) => (s.select[jobId] === 'auto' ? nextUnit(s, jobId)?.model || null : s.select[jobId])
export const unitText = (u) => (u ? [u.seq, u.suffix, u.vin].filter(Boolean).join(' / ') : '-')

/** Rekaman master, bukan riwayat dan bukan rekaman data latih. */
export const isMaster = (m) => ['draft', 'review', 'approved'].includes(m.status)

export function readiness(state, jobId, model) {
  const cam = state.cameras.find((c) => c.jobId === jobId)
  const m = activeMaster(state.masters, jobId, model)
  if (!cam || !cam.ref) return { ready: false, why: 'Posisi kamera belum ada', cam, master: m }
  if (!cam.on) return { ready: false, why: 'Kamera mati', cam, master: m }
  if (!model) return { ready: false, why: 'Belum ada unit berikutnya di manifest produksi', cam, master: m }
  if (!stepsOf(state.jobs.find((j) => j.id === jobId), model).length) return { ready: false, why: `Belum ada urutan kerja untuk ${model}`, cam, master: m }
  if (!m) return { ready: false, why: `Belum ada master untuk ${model}`, cam, master: m }
  return { ready: true, why: '', cam, master: m }
}

/** Menyetujui master baru: master lama jadi riwayat, tidak dihapus. */
export function approveMaster(masters, id, by, at) {
  const t = masters.find((m) => m.id === id)
  if (!t || t.status !== 'review') return masters
  return masters.map((m) =>
    m.id === id
      ? { ...m, status: 'approved', approvedBy: by, approvedAt: at }
      : m.jobId === t.jobId && m.model === t.model && m.status === 'approved'
        ? { ...m, status: 'archived', archivedAt: at }
        : m,
  )
}

/** Anotasi baru boleh dikirim kalau setiap langkah punya waktu berurutan dan area kerja. */
export function annotationIssues(segs, steps) {
  const out = []
  let prev = 0
  steps.forEach((s, i) => {
    const g = segs[i] || {}
    if (g.s == null || g.e == null) return out.push(`Langkah ${i + 1} belum punya waktu mulai dan selesai`)
    if (g.e <= g.s) out.push(`Langkah ${i + 1}: waktu selesai harus setelah mulai`)
    else if (g.s < prev - 0.05) out.push(`Langkah ${i + 1} dimulai sebelum langkah ${i} selesai`)
    if (!g.area) out.push(`Langkah ${i + 1} belum punya area kerja`)
    prev = g.e
  })
  return out
}
