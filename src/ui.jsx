import { useEffect, useRef } from 'react'
import img from './assets/kamera-contoh.jpg'
export const SAMPLE = img

const P = {
  urung: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', ulang: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', bantu: 'M9 9a3 3 0 115 2.2c-1.2.9-2 1.4-2 2.8M12 18v.01',
  putar: 'M7 4l13 8-13 8z', jeda: 'M8 5v14M16 5v14',
  live: 'M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9C23 8.8 23 15.1 19.1 19M12 11.5v1',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  putus: 'M21 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11M9 11l3 3L22 4',
  jam: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2',
  bel: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  cpu: 'M6 6h12v12H6zM9.5 9.5h5v5h-5zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  scan: 'M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M8 12l3 3 5-6',
  timer: 'M10 2h4M12 14l3-3M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  awas: 'M12 3L2 20h20L12 3zM12 10v4M12 17v.01',
  besar: 'M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5',
  log: 'M4 5h16M4 10h10M4 15h16M4 20h10',
  menu: 'M4 6h16M4 12h16M4 18h16',
  tutup: 'M6 6l12 12M18 6L6 18',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  ng: 'M6 6l12 12M18 6L6 18',
  cek: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 18.4v.2',
  run: 'M8 5.5l10 6.5-10 6.5z',
  off: 'M6 12h12',
}
export const Icon = ({ n, s = 22, w = 2 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
)
export const Status = ({ k, children }) => <span className={`status s-${k}`}><Icon n={k} s={18} w={2.8} />{children}</span>
export const Btn = ({ kind = 'second', icon, children, ...p }) => <button type="button" className={`btn b-${kind}`} {...p}>{icon && <Icon n={icon} s={20} w={2.6} />}{children}</button>
export const Card = ({ title, icon, right, children, className = '', ...p }) => (
  <section className={`card ${className}`} {...p}>
    {title && <header>{icon && <Icon n={icon} />}<h2>{title}</h2>{right}</header>}
    {children}
  </section>
)
export const Field = ({ label, children, hint }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
export const Select = ({ label, value, onChange, options, ...p }) => (
  <Field label={label}><select value={value} onChange={(e) => onChange(e.target.value)} {...p}>{options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t}</option> })}</select></Field>
)
export const Input = ({ label, hint, onChange, ...p }) => <Field label={label} hint={hint}><input onChange={(e) => onChange(e.target.value)} {...p} /></Field>
export const Page = ({ icon, title, sub, right, children }) => (
  <>
    <div className="head"><div className="ttl"><span className="tile"><Icon n={icon} s={24} /></span><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div></div>{right && <div className="acts">{right}</div>}</div>
    {children}
  </>
)
/** list: [[kunci, nama]]. Tab yang dibuka ada di alamat halaman. */
export const Tabs = ({ list, cur, base }) => <nav className="tabs" aria-label="Bagian halaman">{list.map(([k, t]) => <a key={k} href={`#/${base}/${k}`} aria-current={k === cur ? 'page' : undefined}>{t}</a>)}</nav>
/** Nomor halaman dengan lompatan. page mulai dari 0. */
export function Pager({ page, pages, onPage }) {
  const near = [...new Set([0, page - 1, page, page + 1, pages - 1])].filter((x) => x >= 0 && x < pages)
  return <nav className="row pager" aria-label="Halaman"><Btn disabled={!page} onClick={() => onPage(page - 1)}>Sebelumnya</Btn>
    {near.map((x, i) => <span key={x} className="row" style={{ gap: 6 }}>{i > 0 && x - near[i - 1] > 1 && <span className="muted">...</span>}<button type="button" className="pg" aria-current={x === page ? 'page' : undefined} aria-label={`Halaman ${x + 1}`} onClick={() => onPage(x)}>{x + 1}</button></span>)}
    <Btn disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Berikutnya</Btn></nav>
}
export const Table = ({ cols, rows, empty = 'Belum ada data.' }) => (
  <div className="tw"><table><thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.t || <span className="sr">Tindakan</span>}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i} className={cols[i].num ? 'num' : ''}>{c}</td>)}</tr>) : <tr><td colSpan={cols.length} className="muted">{empty}</td></tr>}</tbody></table></div>
)
export function Modal({ title, onClose, children, wide }) {
  const ref = useRef()
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }} className={wide ? 'wide' : ''} aria-label={title}>
      <div className="mh"><h2>{title}</h2><button type="button" className="ib" onClick={onClose} aria-label="Tutup"><Icon n="tutup" /></button></div>
      {children}
    </dialog>
  )
}

/** Mode contoh memakai gambar contoh. Mode sungguhan tidak pernah menampilkannya. */
export const look = { sample: true }
const LINES = [[0, 1], [0, 2], [2, 4], [1, 3], [3, 5], [0, 6], [1, 7], [6, 7]]
const HC = { off: '#fff', ok: 'var(--ok)', cek: 'var(--cek)', ng: 'var(--ng)' }
/** Gambar kamera dengan titik tubuh, area kerja, dan area berikutnya. Area dalam 0..1. */
export function Camera({ area, next, left = 'ok', right = 'ok', person, skeleton = true, src, pose, empty = 'Tidak ada gambar kamera', children, label, className = '', ...p }) {
  // tangan kiri operator ada di sisi kanan gambar karena menghadap kamera
  const box = (a, cls) => <rect className={cls} x={a.x * 960} y={a.y * 540} width={a.w * 960} height={a.h * 540} rx="6" />
  const real = !look.sample || pose !== undefined
  return (
    <div className={`cam ${className}`} role="img" aria-label={label || 'Gambar kamera'} {...p}>
      {src || (real ? <div className="none"><b>{empty}</b></div> : <img src={img} alt="" draggable="false" />)}
      <svg viewBox="0 0 960 540" preserveAspectRatio="none">
        {person && !real && <rect className="person" x="196" y="22" width="326" height="282" />}
        {next && box(next, 'next')}
        {area && box(area, 'area')}
        {pose && <g>{pose.b && LINES.map(([a, b]) => pose.b[a] && pose.b[b] && <path key={`${a}${b}`} className="bone" d={`M${pose.b[a][0] * 960} ${pose.b[a][1] * 540}L${pose.b[b][0] * 960} ${pose.b[b][1] * 540}`} />)}{[[pose.l, left], [pose.r, right]].map(([p, k], i) => p && <circle key={i} className="hand" cx={p[0] * 960} cy={p[1] * 540} r="11" fill={HC[k]} />)}</g>}
        {skeleton && !real && <g><path className="bone" d="M270 255L248 185L268 112L400 110L430 155L472 214M334 111V215" />{[[268, 112], [400, 110], [248, 185], [430, 155]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" fill="#fff" />)}
          <circle className="hand" cx="270" cy="255" r="11" fill={HC[right]} /><circle className="hand" cx="472" cy="214" r="11" fill={HC[left]} /></g>}
      </svg>
      {children}
    </div>
  )
}
/** tone: ok (di bawah batas) atau ng (lewat batas). */
export const Bar = ({ v, label, tone = '' }) => <div className={`bar ${tone}`} role="progressbar" aria-label={label} aria-valuenow={Math.round(Math.min(1, v) * 100)} aria-valuemin="0" aria-valuemax="100"><i style={{ transform: `scaleX(${Math.min(1, v)})` }} /></div>

const f = (o) => new Intl.DateTimeFormat('id-ID', o)
export const jam = (t) => f({ hour: '2-digit', minute: '2-digit' }).format(t)
export const jamDtk = (t) => f({ hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(t)
export const tgl = (t) => f({ day: 'numeric', month: 'short', year: 'numeric' }).format(t)
export const isoDay = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
/** Tangan mana yang ditandai bermasalah pada gambar. */
export const handMarks = (s) => {
  if (!s || s.res === 'ok') return { left: 'ok', right: 'ok' }
  const l = /kiri/i.test(s.reason), r = /kanan/i.test(s.reason)
  return { left: l || (!l && !r) ? s.res : 'ok', right: r || (!l && !r) ? s.res : 'ok' }
}
