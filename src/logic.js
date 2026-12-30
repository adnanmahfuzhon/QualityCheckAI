// Aturan bisnis QualityCheckAI. Tidak bergantung pada tampilan supaya mudah diuji.

export const RES = { ok: 'OK', cek: 'Perlu dicek', ng: 'NG' }
export const HANDS = { both: 'Kedua tangan', left: 'Tangan kiri', right: 'Tangan kanan', any: 'Salah satu tangan' }

export const DEFAULT_RULES = {
  minSec: 0.5, // waktu minimal tangan di area kerja
  margin: 5, // kelonggaran area kerja, persen
  hidden: 'cek', // hasil kalau tangan tidak terlihat
  overTime: 'catat', // lewat target waktu hanya dicatat, bukan NG
  remindMin: 15, // GL diingatkan
  escalateMin: 30, // naik ke SH
}

export const RIGHTS = {
  lihat: { label: 'Melihat live dan riwayat', roles: ['Admin', 'SH', 'GL', 'Pemantau'] },
  putuskan: { label: 'Memutuskan hasil dan menutup NG', roles: ['SH', 'GL'] },
  anotasi: { label: 'Merekam dan membuat anotasi', roles: ['Admin', 'SH', 'GL'] },
  setujui: { label: 'Menyetujui master', roles: ['SH', 'GL'] },
  atur: { label: 'Mengatur kamera, model AI, dan pengguna', roles: ['Admin'] },
}
export const ROLES = ['Admin', 'SH', 'GL', 'Pemantau']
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
  if (obs.skipped) return { res: 'ng', reason: 'Langkah terlewat, urutan kerja tidak sesuai.' }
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

export function readiness(state, jobId, model) {
  const cam = state.cameras.find((c) => c.jobId === jobId)
  const m = activeMaster(state.masters, jobId, model)
  if (!cam || !cam.ref) return { ready: false, why: 'Posisi kamera belum ada', cam, master: m }
  if (!cam.on) return { ready: false, why: 'Kamera mati', cam, master: m }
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
