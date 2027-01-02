// Bagian bersama layar anotasi: panggung gambar, kendali video, garis waktu, dan pintasan keyboard.
import { useEffect, useRef, useState } from 'react'
import { Btn, Icon, Modal } from './ui.jsx'
import { dtk } from './logic.js'

/** keys: { 'Space': fn, 'Shift+ArrowLeft': fn }. Tidak aktif saat mengetik atau saat dialog terbuka. */
export function useKeys(keys) {
  const r = useRef(keys)
  r.current = keys
  useEffect(() => {
    const f = (e) => {
      if (e.defaultPrevented || e.altKey || document.querySelector('dialog[open]')) return
      if (/^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.type !== 'range')) return
      const k = `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.shiftKey && e.key !== '?' ? 'Shift+' : ''}${e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key}`, go = r.current[k]
      if (!go) return
      e.preventDefault()
      go()
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
}
/** Riwayat urungkan. push({ undo, redo }) */
export function useUndo() {
  const [h, setH] = useState({ past: [], next: [] })
  return {
    push: (x) => setH((v) => ({ past: [...v.past, x].slice(-100), next: [] })),
    undo: h.past.length ? () => { const x = h.past.at(-1); x.undo(); setH({ past: h.past.slice(0, -1), next: [x, ...h.next] }) } : null,
    redo: h.next.length ? () => { const x = h.next[0]; x.redo(); setH({ past: [...h.past, x], next: h.next.slice(1) }) } : null,
  }
}
export const UndoBtns = ({ h }) => <><button type="button" className="ib" aria-label="Urungkan" disabled={!h.undo} onClick={() => h.undo()} title="Urungkan (Ctrl+Z)"><Icon n="urung" /></button><button type="button" className="ib" aria-label="Ulangi" disabled={!h.redo} onClick={() => h.redo()} title="Ulangi (Ctrl+Shift+Z)"><Icon n="ulang" /></button></>

export function Help({ list }) {
  const [on, setOn] = useState(false)
  useKeys({ '?': () => setOn(true) })
  return <><button type="button" className="ib" aria-label="Pintasan keyboard" title="Pintasan keyboard (?)" onClick={() => setOn(true)}><Icon n="bantu" /></button>{on && <Modal title="Pintasan keyboard" onClose={() => setOn(false)}><dl className="keys">{list.map(([k, t]) => <div key={k}><dt>{k.split(' / ').map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{t}</dd></div>)}</dl></Modal>}</>
}

/** Gambar sebesar mungkin, bisa diperbesar untuk objek kecil. */
export function Stage({ children, tip }) {
  const [z, setZ] = useState(1)
  return <div className="stage"><div className="stage-in"><div className="stage-z" style={{ '--z': z }}>{children}</div></div>
    {tip && <span className="tag stage-tip">{tip}</span>}
    <div className="stage-zoom">{[1, 2, 3].map((x) => <button key={x} type="button" aria-pressed={z === x} aria-label={`Perbesar ${x} kali`} onClick={() => setZ(x)}>{x}x</button>)}</div></div>
}
export const SPEED = [0.25, 0.5, 1, 2]
export function PlayBar({ p, dur, step = 0.1, big = 1, disabled, children }) {
  return <div className="row play">
    <button type="button" className="ib" aria-label={p.play ? 'Jeda' : 'Putar'} title="Spasi" disabled={disabled} onClick={p.toggle}><Icon n={p.play ? 'jeda' : 'putar'} /></button>
    <div className="row tight">{[[-big, `-${String(big).replace('.', ',')}`], [-step, `-${String(step).replace('.', ',')}`], [step, `+${String(step).replace('.', ',')}`], [big, `+${String(big).replace('.', ',')}`]].map(([d, t]) => <button key={t} type="button" className="mini" disabled={disabled} aria-label={`${d < 0 ? 'Mundur' : 'Maju'} ${Math.abs(d)} detik`} onClick={() => p.nudge(d)}>{t}</button>)}</div>
    <span className="num clock">{dtk(p.t)} <span className="muted">/ {dtk(dur)} dtk</span></span>
    <label className="row tight"><span className="sr">Kecepatan video</span><select className="mini" value={p.rate} onChange={(e) => p.setRate(+e.target.value)}>{SPEED.map((x) => <option key={x} value={x}>{String(x).replace('.', ',')}x</option>)}</select></label>
    {children}</div>
}
/**
 * Garis waktu langkah. Ujung langkah terpilih bisa digeser, klik di tempat kosong memindahkan video.
 * onEdge(k, { s } | { e }) dipanggil setelah ujung dilepas.
 */
export function Timeline({ segs, dur, p, cur, onPick, onEdge, disabled, children }) {
  const [z, setZ] = useState(dur > 60 ? 2 : 1), box = useRef(), bar = useRef(), [d, setD] = useState(null)
  const at = (e) => { const b = bar.current.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - b.left) / b.width) * dur)) }
  // garis waktu yang diperbesar mengikuti posisi video
  useEffect(() => { const b = box.current, x = (p.t / dur) * b.scrollWidth; if (!d && (x < b.scrollLeft + 20 || x > b.scrollLeft + b.clientWidth - 20)) b.scrollLeft = x - b.clientWidth / 3 }, [p.t, z])
  const lim = (k, side, t) => { const g = segs[k], r = Math.round(t * 10) / 10; return side === 's' ? Math.min((g.e ?? dur) - 0.1, Math.max(segs[k - 1]?.e ?? 0, r)) : Math.max(g.s + 0.1, Math.min(segs[k + 1]?.s ?? dur, r)) }
  const grip = (k, side) => !disabled && <i className={`grip ${side}`} onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setD({ k, side, v: segs[k][side] }) }} onPointerMove={(e) => { if (!d) return; const v = lim(k, side, at(e)); setD({ k, side, v }); p.seek(v) }} onPointerUp={() => { if (d && d.v !== segs[k][side]) onEdge(k, { [side]: d.v }); setD(null) }} onPointerCancel={() => setD(null)} />
  const every = [1, 2, 5, 10, 20, 30, 60].find((x) => (dur / x) <= 14 * z) || 60
  return <div className="tl"><div className="tl-box" ref={box}><div className="tl-bar" ref={bar} style={{ width: `${z * 100}%` }} onPointerDown={(e) => { if (e.target.closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); p.seek(at(e)) }} onPointerMove={(e) => e.buttons && !d && !e.target.closest('button') && p.seek(at(e))}>
    {Array.from({ length: Math.floor(dur / every) + 1 }, (_, i) => <span key={i} className="tick" style={{ left: `${((i * every) / dur) * 100}%` }}>{i * every}</span>)}
    {segs.map((g, k) => { if (g.s == null) return null; const v = d?.k === k ? { ...g, [d.side]: d.v } : g, e = v.e ?? Math.max(v.s + 0.05, k === cur ? p.t : v.s); return <button key={k} type="button" className={`sg ${k === cur ? 'cur' : ''} ${v.e != null && v.area ? 'done' : ''} ${v.e == null ? 'open' : ''}`} style={{ left: `${(v.s / dur) * 100}%`, width: `${((e - v.s) / dur) * 100}%` }} aria-label={`Langkah ${k + 1}, ${dtk(v.s)} sampai ${v.e == null ? 'belum selesai' : dtk(v.e)}`} onClick={() => onPick(k)}>{k + 1}{k === cur && v.e != null && <>{grip(k, 's')}{grip(k, 'e')}</>}</button> })}
    <b className="head-line" style={{ left: `${(p.t / dur) * 100}%` }} /></div></div>
    <div className="row between"><div className="row tight">{children}</div><div className="row tight" role="group" aria-label="Perbesar garis waktu">{[1, 2, 4, 8].map((x) => <button key={x} type="button" className="mini" aria-pressed={z === x} aria-label={`Perbesar garis waktu ${x} kali`} onClick={() => setZ(x)}>{x}x</button>)}</div></div></div>
}
