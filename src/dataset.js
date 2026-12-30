// Data latih dalam susunan COCO yang dibaca YOLOX. Semua dibuat di browser.
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0 }
/** Zip tanpa kompresi, karena isinya sudah JPG. files: [{ name, data: Uint8Array }] */
export function zip(files) {
  const enc = new TextEncoder(), out = [], dir = []
  let at = 0
  const push = (list, b) => { list.push(b); return b.length }
  for (const f of files) {
    const name = enc.encode(f.name), h = new DataView(new ArrayBuffer(30)), c = crc(f.data), n = f.data.length
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true)
    h.setUint32(14, c, true); h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, name.length, true)
    const d = new DataView(new ArrayBuffer(46))
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 33, true)
    d.setUint32(16, c, true); d.setUint32(20, n, true); d.setUint32(24, n, true); d.setUint16(28, name.length, true); d.setUint32(42, at, true)
    push(dir, new Uint8Array(d.buffer)); push(dir, name)
    at += push(out, new Uint8Array(h.buffer)) + push(out, name) + push(out, f.data)
  }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22))
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true)
  return new Blob([...out, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' })
}
/** Hanya kotak yang sudah diterima orang. Saran YOLO yang belum diperiksa tidak ikut. */
export const accepted = (m) => m.boxes.filter((b) => !b.draft)
/** images: [{ file, width, height, boxes }] menjadi anotasi COCO dengan nomor kelas mulai 1. */
export function coco(images, labels) {
  const cat = new Map(labels.map((l, i) => [l.id, i + 1]))
  let id = 0
  return {
    info: { description: 'Data latih QualityCheckAI' }, licenses: [],
    images: images.map((x, i) => ({ id: i + 1, file_name: x.file, width: x.width, height: x.height })),
    annotations: images.flatMap((x, i) => x.boxes.map((b) => { const w = b.w * x.width, h = b.h * x.height; return { id: ++id, image_id: i + 1, category_id: cat.get(b.label), bbox: [b.x * x.width, b.y * x.height, w, h].map((v) => +v.toFixed(2)), area: +(w * h).toFixed(2), iscrowd: 0 } })),
    categories: labels.map((l, i) => ({ id: i + 1, name: l.name, supercategory: 'kerja' })),
  }
}
/** Tiap gambar ke-5 dipakai menguji. Kalau gambarnya kurang dari 5, gambar yang sama dipakai untuk keduanya. */
export const split = (list) => (list.length < 5 ? [list, list] : [list.filter((_, i) => i % 5 !== 4), list.filter((_, i) => i % 5 === 4)])
export function build(images, labels) {
  const enc = new TextEncoder(), [train, val] = split(images), files = [{ name: 'dataset/kelas.txt', data: enc.encode(labels.map((l) => l.name).join('\n') + '\n') }]
  for (const [dir, l] of [['train2017', train], ['val2017', val]]) {
    files.push({ name: `dataset/annotations/instances_${dir}.json`, data: enc.encode(JSON.stringify(coco(l, labels))) })
    for (const x of l) files.push({ name: `dataset/${dir}/${x.file}`, data: x.jpg })
  }
  return zip(files)
}
