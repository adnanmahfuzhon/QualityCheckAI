// Menentukan kapan AI mengecek langkah tertentu, dari posisi tangan dan objek di setiap gambar.
// Tidak bergantung pada model AI: yang masuk hanya titik tangan dan kotak objek, semua dalam 0..1.
import { inArea } from './logic.js'

const HAND = { both: ['left', 'right'], any: ['left', 'right'], left: ['left'], right: ['right'] }

/**
 * segs: langkah dari master ({ area, hand, minSec, target, when, obj }).
 * frame(): { at (milidetik), left: {x,y}|null, right: {x,y}|null, objects: [{ label, x, y, w, h }] }
 * Mengembalikan daftar kejadian: { type: 'start' } | { type: 'step', step } | { type: 'step-end', step, dur, obs } | { type: 'end' }
 *
 * Aturan:
 * - Siklus mulai saat pemicu langkah 1 terpenuhi.
 * - Langkah mulai saat pemicunya terpenuhi: tangan masuk area kerja, objek tertentu ada di area kerja, atau langsung sesudah langkah sebelumnya.
 * - Langkah selesai saat tangan sudah cukup lama di area dan (a) keluar area selama leaveSec, atau (b) langkah berikutnya mulai.
 * - Kalau langkah yang lebih jauh terdeteksi selama skipSec, langkah di antaranya dianggap terlewat.
 */
export function createTracker(segs, rules) {
  let i = -1, n = 0, last = null, began = 0, out = 0, far = -1, farSec = 0, obs = null
  const inside = (g, p) => !!p && !!g.area && inArea(p, g.area, rules.margin)
  const hands = (g, f) => HAND[g.hand].some((h) => inside(g, f[h]))
  const objek = (g, f) => (f.objects || []).some((o) => o.label === g.obj && inside(g, { x: o.x + o.w / 2, y: o.y + o.h / 2 }))
  const hit = (g, f) => (g.when === 'objek' ? objek(g, f) : g.when === 'urut' ? false : hands(g, f))
  const enough = () => { const g = segs[i], l = obs.left >= g.minSec, r = obs.right >= g.minSec; return g.hand === 'both' ? l && r : g.hand === 'any' ? l || r : g.hand === 'left' ? l : r }

  function frame(f) {
    const ev = [], dt = last == null ? 0 : Math.min(1, Math.max(0, (f.at - last) / 1000))
    last = f.at
    if (n >= segs.length) return ev
    const begin = (k) => { i = k; began = f.at; out = 0; far = -1; farSec = 0; obs = { left: 0, right: 0, hiddenLeft: 0, hiddenRight: 0 }; ev.push({ type: 'step', step: k + 1 }) }
    const finish = () => {
      ev.push({ type: 'step-end', step: i + 1, dur: +((f.at - began) / 1000).toFixed(2), obs: Object.fromEntries(Object.entries(obs).map(([k, v]) => [k, +v.toFixed(2)])) })
      n = i + 1; i = -1; far = -1; farSec = 0
      if (n >= segs.length) ev.push({ type: 'end' })
      else if (segs[n].when === 'urut') begin(n)
    }
    /** Langkah lebih jauh yang sudah terdeteksi cukup lama. */
    const ahead = (from) => {
      const k = segs.findIndex((g, x) => x >= from && hit(g, f))
      if (k < 0) { far = -1; farSec = 0; return -1 }
      farSec = k === far ? farSec + dt : 0
      far = k
      return farSec >= rules.skipSec ? k : -1
    }

    if (i < 0) {
      if (hit(segs[n], f) || (n === 0 && segs[0].when === 'urut' && hands(segs[0], f))) { if (n === 0) ev.push({ type: 'start' }); begin(n); return ev }
      if (n === 0) return ev // siklus hanya dimulai dari langkah 1
      const k = ahead(n + 1)
      if (k >= 0) begin(k)
      return ev
    }
    const g = segs[i]
    for (const [h, hid] of [['left', 'hiddenLeft'], ['right', 'hiddenRight']]) { if (inside(g, f[h])) obs[h] += dt; else if (!f[h]) obs[hid] += dt }
    const here = hands(g, f), next = segs[i + 1]
    out = here ? 0 : out + dt
    if (enough()) {
      // dua langkah berurutan di area yang sama: tangan tidak pernah keluar, jadi dipakai target waktu
      const moved = next && hit(next, f) && (!here || next.when === 'objek' || (f.at - began) / 1000 >= g.target)
      if (moved) { finish(); if (i < 0) begin(n); return ev }
      if (out >= rules.leaveSec) finish()
      return ev
    }
    if (!here) { const k = ahead(i + 1); if (k >= 0) { finish(); if (k >= n && n < segs.length && i !== k) begin(k) } }
    return ev
  }
  return { frame }
}
/** Pasangan langkah berurutan yang areanya hampir sama, sehingga AI sulit tahu kapan pindah langkah. */
export function sameArea(segs) {
  const out = []
  for (let k = 1; k < segs.length; k++) {
    const a = segs[k - 1].area, b = segs[k].area
    if (!a || !b || (segs[k].when || 'tangan') !== 'tangan') continue
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
    if (w > 0 && h > 0 && (w * h) / (a.w * a.h + b.w * b.h - w * h) > 0.6) out.push(k)
  }
  return out
}
