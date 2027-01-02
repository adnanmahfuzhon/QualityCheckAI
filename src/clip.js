// Klip satu langkah: beberapa gambar JPEG dengan waktu dan titik tubuhnya, dijadikan satu berkas.
const MAX = 120
/** frames: [{ at, blob, pose }] berurutan waktu. */
export function pack(frames) {
  const step = Math.max(1, Math.ceil(frames.length / MAX)), l = frames.filter((_, i) => i % step === 0)
  const head = new TextEncoder().encode(JSON.stringify(l.map((f) => ({ t: f.at - l[0].at, n: f.blob.size, pose: f.pose }))))
  const n = new DataView(new ArrayBuffer(4))
  n.setUint32(0, head.length)
  return new Blob([n.buffer, head, ...l.map((f) => f.blob)], { type: 'application/octet-stream' })
}
export async function unpack(blob) {
  const n = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0)
  let at = 4 + n
  return JSON.parse(await blob.slice(4, at).text()).map((f) => { const b = blob.slice(at, at + f.n, 'image/jpeg'); at += f.n; return { t: f.t, pose: f.pose, blob: b } })
}
