import { SAMPLE } from './ui.jsx'

export const loadSample = () => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Gambar contoh tidak bisa dibuka.')); i.src = SAMPLE })
/** Memindahkan video ke waktu t dan menunggu gambarnya siap. */
export const seekTo = (v, t) => new Promise((ok, no) => {
  const end = (f, x) => { clearTimeout(k); v.removeEventListener('seeked', done); f(x) }
  const done = () => end(ok), k = setTimeout(() => end(no, new Error('Video terlalu lama dibuka.')), 10000)
  v.addEventListener('seeked', done)
  v.currentTime = t + 0.001
})
export async function openVideo(blob) {
  const v = document.createElement('video')
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob)
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('Video tidak bisa dibuka.')) })
  return v
}
export async function jpg(src) {
  const width = src.videoWidth || src.naturalWidth, height = src.videoHeight || src.naturalHeight, c = document.createElement('canvas')
  c.width = width; c.height = height
  c.getContext('2d').drawImage(src, 0, 0)
  const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
  return { width, height, jpg: new Uint8Array(await b.arrayBuffer()) }
}
