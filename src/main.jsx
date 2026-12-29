import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import './style.css'
import { useStore, set, me, advance, checkReminders, queueOf } from './store.js'
import { Icon, Btn, Select, Camera } from './ui.jsx'
import { go, onToast } from './nav.js'
import { Live, Cameras, Decisions, History, CycleDetail, Notifs } from './screens/monitor.jsx'
import { Masters, Record, Annotate, Review, CameraPos, Operators, ModelAI, Users } from './screens/manage.jsx'

const NAV = [['live', 'Live', 'live'], ['kamera', 'Semua kamera', 'grid'], ['keputusan', 'Keputusan GL', 'putus'], ['riwayat', 'Riwayat', 'jam'], ['notifikasi', 'Notifikasi', 'bel'], ['master', 'SOP dan master', 'list'], ['posisi', 'Posisi kamera', 'pin'], ['operator', 'Operator', 'user'], ['model', 'Model AI', 'cpu'], ['pengguna', 'Pengguna', 'users']]
const PARENT = { siklus: 'riwayat', rekam: 'master', anotasi: 'master', review: 'master' }
const SCREENS = {
  live: (a) => <Live jobId={a} />, kamera: () => <Cameras />, keputusan: (a, b) => <Decisions key={a + b} cid={a} i={b} />, riwayat: () => <History />, siklus: (a) => <CycleDetail key={a} id={a} />, notifikasi: () => <Notifs />,
  master: () => <Masters />, rekam: (a, b) => <Record key={a + b} jobId={a} model={b} />, anotasi: (a) => <Annotate id={a} />, review: (a) => <Review id={a} />, posisi: (a) => <CameraPos jobId={a} />, operator: () => <Operators />, model: () => <ModelAI />, pengguna: () => <Users />,
}
const route = () => location.hash.replace(/^#\//, '').split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })

function Login() {
  const s = useStore()
  const [id, setId] = useState(s.users[0].id)
  return <div className="login"><form onSubmit={(e) => { e.preventDefault(); set((x) => ({ userId: id, users: x.users.map((u) => (u.id === id ? { ...u, last: Date.now() } : u)) })); if (!route()[0]) go('/live') }}>
    <span className="logo"><Icon n="scan" s={32} /></span><div><h1>QualityCheckAI</h1><p className="muted">Masuk untuk memantau pekerjaan secara live.</p></div>
    <Select label="Masuk sebagai" value={id} onChange={setId} options={s.users.map((u) => [u.id, `${u.name}, ${u.role}`])} /><button className="btn b-main">Masuk</button>
    <p className="small muted">Versi uji coba. Nama, video, dan hasil AI masih contoh. Kata sandi dipasang bersama server.</p></form><Camera label="Contoh pemantauan" skeleton={false} /></div>
}

function App() {
  const s = useStore()
  const [r, setR] = useState(route), [open, setOpen] = useState(false), [msg, setMsg] = useState('')
  const user = me(s)
  useEffect(() => { const f = () => { setR(route()); setOpen(false); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { let t; onToast((x) => { setMsg(x); clearTimeout(t); t = setTimeout(() => setMsg(''), 3500) }) }, [])
  useEffect(() => { if (!open) return; const f = (e) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [open])
  if (!user) return <Login />
  const page = SCREENS[r[0]] ? r[0] : 'live', act = PARENT[page] || page, label = NAV.find((n) => n[0] === act)[1]
  const badge = { keputusan: queueOf(s).length, notifikasi: s.notifs.filter((n) => !n.read).length }
  const on = s.cameras.filter((c) => c.on).length, off = s.cameras.length - on
  return (
    <div className="app" onClick={(e) => open && !e.target.closest('.side,.top') && setOpen(false)}>
      <div className="top"><button className="ib" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon n="menu" /></button>{label}</div>
      <nav className={`side ${open ? 'open' : ''}`} aria-label="Menu utama"><div className="brand"><span><Icon n="scan" s={24} /></span>QualityCheckAI</div>
        {NAV.map(([k, t, i]) => <a key={k} href={`#/${k}`} aria-current={k === act ? 'page' : undefined}><Icon n={i} s={20} />{t}{badge[k] > 0 && <em>{badge[k]}</em>}</a>)}
        <div className="sys"><div><span className="dot" style={{ background: `var(--${off ? 'cek' : 'ok'})` }} /><b>{on} dari {s.cameras.length} kamera</b><br /><span className="muted">{off ? `${off} kamera mati` : 'Semua menyala'}</span></div><div className="muted">{user.name}, {user.role}<br /><button onClick={() => set(() => ({ userId: null }))}>Keluar</button></div></div></nav>
      <main>{SCREENS[page](r[1], r[2])}</main>
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  )
}

setInterval(() => { if (me()) advance() }, 100)
setInterval(() => { if (me()) checkReminders() }, 5000)
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
