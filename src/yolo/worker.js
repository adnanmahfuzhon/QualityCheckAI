// YOLOX jalan di sini supaya layar tidak tersendat. Gambar tidak keluar dari komputer pengguna.
import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { toInput, decode } from './decode.js'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, import.meta.url).href }
let session, size = 416, kelas = 0
async function run(input) {
  const o = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) })
  return o[session.outputNames[0]]
}
const jobs = {
  async load({ model }) {
    session = await ort.InferenceSession.create(new Uint8Array(model))
    const shape = session.inputMetadata?.[0]?.shape
    if (!shape || shape.length !== 4 || shape[1] !== 3 || shape[2] !== shape[3] || !(shape[2] > 0) || shape[2] % 32) throw new Error('Bentuk masukan model bukan YOLOX.')
    size = shape[2]
    const o = await run(new Float32Array(3 * size * size).fill(114)), g = size / 8
    if (o.dims.length !== 3 || o.dims[1] !== (g * g * 21) / 16 || o.dims[2] < 6) throw new Error('Bentuk keluaran model bukan YOLOX.')
    kelas = o.dims[2] - 5
    return { size, kelas }
  },
  async detect({ bitmap, min }) {
    const at = performance.now(), r = Math.min(size / bitmap.width, size / bitmap.height), w = Math.round(bitmap.width * r), h = Math.round(bitmap.height * r)
    const cv = new OffscreenCanvas(size, size), cx = cv.getContext('2d', { willReadFrequently: true })
    cx.fillStyle = 'rgb(114,114,114)'
    cx.fillRect(0, 0, size, size)
    cx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const o = await run(toInput(cx.getImageData(0, 0, size, size).data, size))
    return { boxes: decode(o.data, o.dims, size, { sx: w / size, sy: h / size, min }), ms: Math.round(performance.now() - at) }
  },
}
let queue = Promise.resolve()
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try { self.postMessage({ id: data.id, value: await jobs[data.job](data) }) } catch (e) { self.postMessage({ id: data.id, error: e?.message || String(e) }) }
  })
}
