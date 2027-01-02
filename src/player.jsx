import { useEffect, useRef, useState } from 'react'
import { getVideo } from './store.js'

/** Video asli kalau ada. Di mode contoh, garis waktunya tiruan. */
export function usePlayer(id, dur) {
  const [url, setUrl] = useState(null), [t, setT] = useState(0), [play, setPlay] = useState(false), [rate, setRate] = useState(1)
  const ref = useRef()
  useEffect(() => { let u; let live = true; getVideo(id).then((b) => { if (b && live) { u = URL.createObjectURL(b); setUrl(u) } }); return () => { live = false; if (u) URL.revokeObjectURL(u) } }, [id])
  useEffect(() => { if (ref.current) ref.current.playbackRate = rate }, [rate, url, play])
  useEffect(() => {
    if (!play) return
    const v = ref.current
    v?.play()?.catch(() => {})
    let last = performance.now(), h
    // waktu mengikuti video yang sebenarnya, supaya tanda langkah tidak meleset kalau video tersendat
    const f = (n) => { const d = ((n - last) / 1000) * rate; last = n; setT((x) => { const y = Math.min(dur, v ? v.currentTime : x + d); if (y >= dur - 0.02 || v?.ended) setPlay(false); return y }); h = requestAnimationFrame(f) }
    h = requestAnimationFrame(f)
    return () => { cancelAnimationFrame(h); v?.pause() }
  }, [play, dur, rate, url])
  const seek = (x) => { const y = Math.max(0, Math.min(dur, +x)); setT(y); if (ref.current) ref.current.currentTime = y }
  return { url, t, play, rate, setRate, ref, seek, nudge: (d) => { setPlay(false); seek(Math.round((t + d) * 10) / 10) }, toggle: () => { if (t >= dur - 0.05) seek(0); setPlay(!play) }, video: url && <video ref={ref} src={url} muted playsInline preload="auto" /> }
}
