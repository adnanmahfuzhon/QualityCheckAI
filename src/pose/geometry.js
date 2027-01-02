// Mengubah 33 titik tubuh dari MediaPipe menjadi titik tangan yang dipakai penilaian. Tanpa browser, supaya bisa diuji.
// Kiri dan kanan menurut badan operator, bukan menurut gambar.
export const HANDS_AT = { left: [15, 17, 19], right: [16, 18, 20] }
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]]
const SEE = 0.5
const inside = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
/** Titik tengah telapak. null kalau pergelangan tidak terlihat atau di luar gambar. */
export function palm(points, side) {
  const [w, ...f] = HANDS_AT[side].map((i) => points[i])
  if (!w || (w.visibility ?? 1) < SEE || !inside(w)) return null
  const l = [w, ...f.filter((p) => p && (p.visibility ?? 1) >= SEE)]
  return { x: l.reduce((a, p) => a + p.x, 0) / l.length, y: l.reduce((a, p) => a + p.y, 0) / l.length }
}
const box = (ps) => { const s = ps.filter((p) => (p.visibility ?? 1) >= SEE), l = s.length > 2 ? s : ps, x = l.map((p) => p.x), y = l.map((p) => p.y); const a = Math.min(...x), b = Math.min(...y); return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b } }
/**
 * Memilih operator kalau ada beberapa orang: yang paling dekat dengan posisi sebelumnya, atau yang paling besar di gambar.
 * before: { x, y } titik tengah operator sebelumnya.
 */
export function pickPerson(people, before) {
  if (!people.length) return null
  const l = people.map((points) => { const b = box(points); return { points, box: b, x: b.x + b.w / 2, y: b.y + b.h / 2, size: b.w * b.h } })
  const big = l.reduce((a, b) => (b.size > a.size ? b : a))
  const near = before && l.map((p) => [p, Math.hypot(p.x - before.x, p.y - before.y)]).sort((a, b) => a[1] - b[1])[0]
  const p = near && near[1] < 0.25 && near[0].size > big.size * 0.35 ? near[0] : big
  return { ...p, left: palm(p.points, 'left'), right: palm(p.points, 'right') }
}
/** Saran area kerja dari titik tangan selama satu langkah. null kalau tangan jarang terlihat. */
export function areaFrom(points, total) {
  if (points.length < 2 || points.length < total * 0.25) return null
  const q = (k, f) => { const s = points.map((p) => p[k]).sort((a, b) => a - b); return s[Math.round((s.length - 1) * f)] }
  let x0 = q('x', 0.1) - 0.05, x1 = q('x', 0.9) + 0.05, y0 = q('y', 0.1) - 0.07, y1 = q('y', 0.9) + 0.07
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1)
  const r = (n) => +n.toFixed(3)
  return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) }
}
/**
 * Pergeseran kamera dari dua gambar abu-abu kecil (w x h), dalam pecahan lebar gambar.
 * Memakai selisih tepi yang paling kecil separuhnya, jadi orang atau mobil yang bergerak tidak ikut dihitung.
 */
export function shiftOf(a, b, w, h, max = 8) {
  const edge = (g) => { const e = new Int16Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; e[i] = Math.min(255, Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + w] - g[i - w])) } return e }
  const A = edge(a), B = edge(b)
  const marks = []
  for (let y = max + 1; y < h - max - 1; y++) for (let x = max + 1; x < w - max - 1; x++) if (A[y * w + x] > 40) marks.push(y * w + x)
  if (marks.length < 60) return null // gambar terlalu polos atau gelap
  let best = null, still = 0
  for (let dy = -max; dy <= max; dy++) for (let dx = -max; dx <= max; dx++) {
    let hit = 0
    for (const i of marks) if (Math.abs(A[i] - B[i + dy * w + dx]) < A[i] * 0.45) hit++
    const s = hit / marks.length
    if (!dx && !dy) still = s
    if (!best || s > best.s) best = { s, dx, dy }
  }
  return { move: Math.hypot(best.dx, best.dy) / w, sure: best.s > 0.35 && best.s > still + 0.12, still }
}
