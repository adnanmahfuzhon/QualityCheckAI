import { useEffect, useRef, useState } from 'react'
import { getVideo } from './store.js'

/** Video asli kalau ada, kalau tidak gambar contoh dengan garis waktu tiruan. */
export function usePlayer(id, dur) {
  const [url, setUrl] = useState(null), [t, setT] = useState(0), [play, setPlay] = useState(false)
  const ref = useRef()
  useEffect(() => { let u; let live = true; getVideo(id).then((b) => { if (b && live) { u = URL.createObjectURL(b); setUrl(u) } }); return () => { live = false; if (u) URL.revokeObjectURL(u) } }, [id])
  useEffect(() => {
    if (!play) return
    ref.current?.play()?.catch(() => {})
    let last = performance.now(), h
    const f = (n) => { const d = (n - last) / 1000; last = n; setT((x) => { const y = Math.min(dur, x + d); if (y >= dur) setPlay(false); return y }); h = requestAnimationFrame(f) }
    h = requestAnimationFrame(f)
    return () => { cancelAnimationFrame(h); ref.current?.pause() }
  }, [play, dur])
  const seek = (x) => { const y = Math.max(0, Math.min(dur, +x)); setT(y); if (ref.current) ref.current.currentTime = y }
  return { url, t, play, ref, seek, toggle: () => { if (t >= dur) seek(0); setPlay(!play) }, video: url && <video ref={ref} src={url} muted playsInline /> }
}
