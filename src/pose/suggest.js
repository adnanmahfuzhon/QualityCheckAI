// Saran area kerja: membaca posisi tangan di rekaman selama satu langkah.
import { openPose } from './index.js'
import { pickPerson, areaFrom } from './geometry.js'
import { openVideo, seekTo } from '../frames.js'

/** jobs: [{ k, s, e, hand }]. onArea(k, area|null) dipanggil setiap langkah selesai. stop() true menghentikan. */
export async function suggestAreas(blob, jobs, { onArea, stop = () => false }) {
  const v = await openVideo(blob)
  let ai
  try {
    ai = await openPose('full', 'IMAGE')
    for (const { k, s, e, hand } of jobs) {
      const n = Math.max(4, Math.min(14, Math.round((e - s) / 0.3))), pts = []
      let last = null, t0 = performance.now()
      for (let i = 0; i < n; i++) {
        if (stop()) return
        await seekTo(v, s + ((e - s) * (i + 0.5)) / n)
        const p = pickPerson(ai.find(v), last)
        if (!p) continue
        last = p
        if (hand !== 'right' && p.left) pts.push({ ...p.left, side: 'left' })
        if (hand !== 'left' && p.right) pts.push({ ...p.right, side: 'right' })
      }
      // "salah satu tangan": dipakai tangan yang lebih sering terlihat dan lebih tenang, supaya area tidak terlalu lebar
      const one = (h) => pts.filter((p) => p.side === h), area = (l) => areaFrom(l, n)
      let a
      if (hand === 'any') { const l = [area(one('left')), area(one('right'))].filter(Boolean); a = l.sort((x, y) => x.w * x.h - y.w * y.h)[0] || null } else if (hand === 'both') { const L = area(one('left')), R = area(one('right')); a = L && R ? areaFrom(pts, n) : null } else a = area(pts)
      onArea(k, a)
      if (ai.gpu && performance.now() - t0 > n * 600) { const o = ai; ai = await openPose('lite', 'IMAGE', false); o.close() }
    }
  } finally { ai?.close(); URL.revokeObjectURL(v.src) }
}
