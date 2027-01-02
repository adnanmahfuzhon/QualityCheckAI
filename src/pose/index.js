// Pengenal tubuh MediaPipe Pose Landmarker (Google, Apache 2.0). Berjalan di perangkat ini, gambarnya tidak dikirim ke luar.
import loader from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import binary from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'

export const POSE = { full: 'MediaPipe Pose, teliti', lite: 'MediaPipe Pose, ringan' }
const abs = (u) => new URL(u, document.baseURI).href

/** mode: VIDEO untuk kamera, IMAGE untuk gambar lepas. GPU dipakai kalau ada. */
export async function openPose(size = 'full', mode = 'VIDEO', useGpu = true) {
  const { PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const files = { wasmLoaderPath: abs(loader), wasmBinaryPath: abs(binary) }
  const make = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: abs(`models/pose_landmarker_${size}.task`), delegate }, runningMode: mode, numPoses: 2, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 })
  let m, gpu = useGpu
  try { m = await make(gpu ? 'GPU' : 'CPU') } catch { gpu = false; try { m = await make('CPU') } catch { throw new Error('AI tidak bisa dijalankan di browser ini. Perbarui Chrome atau Edge, lalu coba lagi.') } }
  let last = 0
  return {
    size, gpu, close: () => m.close(),
    /** Mengembalikan daftar orang, masing-masing 33 titik. */
    find(src, t = performance.now()) { last = Math.max(last + 1, t); return (mode === 'VIDEO' ? m.detectForVideo(src, last) : m.detect(src)).landmarks },
  }
}
