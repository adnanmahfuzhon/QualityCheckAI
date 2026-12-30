import { COCO } from './decode.js'

// Benda umum yang dikenal model bawaan, dipetakan ke nama label di aplikasi.
const BAWAAN = { person: 'Operator', car: 'Badan mobil', truck: 'Badan mobil', bus: 'Badan mobil', bottle: 'Botol' }
export const BUILTIN = { name: 'YOLOX-Tiny bawaan', names: COCO.map((c) => BAWAAN[c] || null) }

function open(model) {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), wait = new Map()
  let n = 0
  w.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); if (data.error) p?.no(new Error(data.error)); else p?.ok(data.value) }
  w.onerror = () => { for (const p of wait.values()) p.no(new Error('YOLO tidak bisa dijalankan di browser ini.')); wait.clear() }
  const call = (job, args, move = []) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no }); w.postMessage({ id, job, ...args }, move) })
  return { ready: call('load', { model }, [model]), call, close: () => w.terminate() }
}
/** Memeriksa berkas model sebelum dipasang. */
export async function inspect(file) {
  const m = open(await file.arrayBuffer())
  try { return await m.ready } finally { m.close() }
}

let cur = null
async function get(detector, loadCustom) {
  const key = detector?.id || 'bawaan'
  if (cur?.key === key) return cur
  cur?.m.then((m) => m.close()).catch(() => {})
  const mine = { key, names: detector ? detector.names : BUILTIN.names }
  mine.m = (async () => {
    let buf
    if (detector) { const b = await loadCustom(detector.id); if (!b) throw new Error('Berkas model hasil latihan tidak ditemukan.'); buf = await b.arrayBuffer() } else {
      const r = await fetch(new URL('models/yolox_tiny.onnx', document.baseURI)).catch(() => null)
      if (!r?.ok) throw new Error('Model YOLO tidak bisa diunduh.')
      buf = await r.arrayBuffer()
    }
    const m = open(buf)
    await m.ready
    return m
  })()
  mine.m.catch(() => { if (cur === mine) cur = null })
  cur = mine
  return mine
}
/** Mendeteksi satu gambar (img, video, atau canvas). Hasil: { ms, boxes: [{ label, score, x, y, w, h }] }. */
export async function detect(source, detector, loadCustom, min = 0.4) {
  const c = await get(detector, loadCustom), m = await c.m, bitmap = await createImageBitmap(source)
  const r = await m.call('detect', { bitmap, min }, [bitmap])
  return { ms: r.ms, boxes: r.boxes.filter((b) => c.names[b.c]).map(({ c: k, ...b }) => ({ ...b, label: c.names[k] })) }
}
