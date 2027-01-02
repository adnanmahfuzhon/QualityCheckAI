import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import './style.css'
import { useStore, useSession, LOCAL, me, switchMode, login, loginLocal, logout, changePassword, queueOf } from './store.js'
import { Icon, Btn, Select, Input, Modal } from './ui.jsx'
import foto from './assets/login.jpg'
import { Annotate } from './screens/annotate.jsx'
import { opens } from './logic.js'
import { resumeCam } from './camera.js'
import { look } from './ui.jsx'
import { go, toast, onToast } from './nav.js'
import { Live, Cameras, Decisions, History, CycleDetail, Notifs } from './screens/monitor.jsx'
import { Boxes } from './screens/label.jsx'
import { Masters, Record, Review, CameraPos, Operators, ModelAI, Users } from './screens/manage.jsx'

const GROUPS = [
  ['Pemantauan', [['live', 'Live', 'live'], ['kamera', 'Semua kamera', 'grid']]],
  ['Tindak lanjut', [['keputusan', 'Keputusan', 'putus'], ['notifikasi', 'Notifikasi', 'bel'], ['riwayat', 'Riwayat', 'jam']]],
  ['Pengaturan AI', [['master', 'Anotasi dan master', 'list'], ['posisi', 'Posisi kamera', 'pin'], ['model', 'Model AI', 'cpu']]],
  ['Data pengguna', [['operator', 'Operator', 'user'], ['pengguna', 'Pengguna', 'users']]],
]
const NAV = GROUPS.flatMap((g) => g[1])
const PARENT = { siklus: 'riwayat', rekam: 'master', anotasi: 'master', review: 'master', kotak: 'master', latih: 'master' }
const SCREENS = {
  live: (a) => <Live jobId={a} />, kamera: () => <Cameras />, keputusan: (a, b) => <Decisions cid={a} i={b} />, riwayat: () => <History />, siklus: (a) => <CycleDetail key={a} id={a} />, notifikasi: () => <Notifs />,
  master: (a) => <Masters tab={a} />, latih: (a, b) => <Record key={'l' + a + b} jobId={a} model={b} clip />, rekam: (a, b) => <Record key={a + b} jobId={a} model={b} />, anotasi: (a) => <Annotate id={a} />, review: (a) => <Review id={a} />, kotak: (a) => <Boxes key={a} id={a} />, posisi: (a) => <CameraPos jobId={a} />, operator: () => <Operators />, model: (a) => <ModelAI tab={a} />, pengguna: (a) => <Users tab={a} />,
}
const route = () => location.hash.replace(/^#\//, '').split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })

function Shell({ onSubmit, title, sub, children }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await onSubmit() } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return <div className="login"><form onSubmit={submit}>
    <span className="logo"><Icon n="scan" s={32} /></span><div><h1>{title}</h1><p className="muted">{sub}</p></div>
    {children(busy)}{err && <p className="err" role="alert">{err}</p>}</form><img src={foto} alt="" /></div>
}
function Login() {
  const s = useStore(), { demo } = useSession()
  const [id, setId] = useState(LOCAL ? s.users[0].id : ''), [pw, setPw] = useState('')
  const enter = async () => { if (LOCAL) loginLocal(id); else await login(id, pw) }
  return <Shell title="QualityCheckAI" sub="Masuk untuk memantau pekerjaan secara live." onSubmit={enter}>{(busy) => <>
    {LOCAL ? <Select label="Masuk sebagai" value={id} onChange={setId} options={s.users.filter((u) => !u.off).map((u) => [u.id, u.name === u.role ? u.name : `${u.name}, ${u.role}`])} />
      : <><Input label="Nama masuk" value={id} onChange={setId} required autoFocus autoComplete="username" autoCapitalize="none" /><Input label="Kata sandi" type="password" value={pw} onChange={setPw} required autoComplete="current-password" /></>}
    <button className="btn b-main" disabled={busy}>{busy ? 'Memeriksa...' : 'Masuk'}</button>
    <p className="small muted">{!LOCAL ? 'Lupa kata sandi? Hubungi admin platform.' : demo ? 'Mode contoh. Nama, gambar, dan hasil AI adalah simulasi.' : 'AI bekerja dari kamera perangkat ini. Data dan video hanya tersimpan di browser ini.'}</p>{LOCAL && <button type="button" className="link" onClick={() => switchMode(!demo)}>{demo ? 'Pakai sungguhan dengan kamera' : 'Lihat mode contoh'}</button>}</>}</Shell>
}
function PasswordFields({ v, set }) {
  const up = (k) => (x) => set({ ...v, [k]: x })
  return <><Input label="Kata sandi lama" type="password" value={v.old} onChange={up('old')} required autoComplete="current-password" /><Input label="Kata sandi baru" type="password" value={v.next} onChange={up('next')} required minLength={8} autoComplete="new-password" hint="Minimal 8 huruf" /><Input label="Ulangi kata sandi baru" type="password" value={v.again} onChange={up('again')} required autoComplete="new-password" /></>
}
const submitPassword = async (v) => { if (v.next !== v.again) throw new Error('Kata sandi baru dan ulangannya belum sama.'); await changePassword(v.old, v.next); toast('Kata sandi diganti') }
function FirstPassword() {
  const [v, set] = useState({ old: '', next: '', again: '' })
  return <Shell title="Ganti kata sandi" sub="Kata sandi awal hanya untuk masuk pertama kali." onSubmit={() => submitPassword(v)}>{(busy) => <><PasswordFields v={v} set={set} /><button className="btn b-main" disabled={busy}>Simpan</button><Btn onClick={logout}>Keluar</Btn></>}</Shell>
}
function PasswordModal({ onClose }) {
  const [v, set] = useState({ old: '', next: '', again: '' }), [err, setErr] = useState('')
  return <Modal title="Ganti kata sandi" onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); try { await submitPassword(v); onClose() } catch (x) { setErr(x.message) } }}><PasswordFields v={v} set={set} />{err && <p className="err" role="alert">{err}</p>}<button className="btn b-main">Simpan</button></form></Modal>
}

/** Lapisan paling atas, supaya pesan tetap terbaca saat jendela dialog terbuka. */
function Toast({ children }) {
  const ref = useRef()
  useEffect(() => { ref.current.showPopover?.() }, [])
  return <div className="toast" role="status" popover="manual" ref={ref}>{children}</div>
}
const leave = async () => { await logout(); go('/live') }

function App() {
  const s = useStore(), ses = useSession(), [pw, setPw] = useState(false)
  const [r, setR] = useState(route), [open, setOpen] = useState(false), [msg, setMsg] = useState('')
  const user = me(s)
  look.sample = ses.demo
  // perangkat yang dipakai sebagai kamera menyala lagi sendiri sesudah halaman dimuat ulang
  useEffect(() => { if (user && !ses.demo && opens(user, 'kamera')) resumeCam() }, [user?.id, ses.demo])
  useEffect(() => { const f = () => { setR(route()); setOpen(false); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { let t; onToast((x) => { setMsg(x); clearTimeout(t); t = setTimeout(() => setMsg(''), 3500) }) }, [])
  useEffect(() => { if (!open) return; const f = (e) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [open])
  const note = msg && <Toast key={msg}>{msg}</Toast>
  if (!LOCAL && ses.user?.mustChange) return <><FirstPassword />{note}</>
  if (!user) return ses.ready && !ses.user ? <><Login />{note}</> : <p className="muted" style={{ padding: 24 }} role="status">{ses.online ? 'Memuat data...' : 'Server tidak bisa dihubungi. Mencoba lagi...'}</p>
  const page = SCREENS[r[0]] ? r[0] : 'live', act = PARENT[page] || page, label = NAV.find((n) => n[0] === act)[1], menu = GROUPS.map(([n, l]) => [n, l.filter(([k]) => opens(user, k))]).filter(([, l]) => l.length)
  const badge = { keputusan: queueOf(s).length, notifikasi: s.notifs.filter((n) => !n.read).length }
  const on = s.cameras.filter((c) => c.on).length, off = s.cameras.length - on
  return (
    <div className="app" onClick={(e) => open && !e.target.closest('.side,.top') && setOpen(false)}>
      <div className="top"><button className="ib" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon n="menu" /></button>{label}</div>
      <nav className={`side ${open ? 'open' : ''}`} aria-label="Menu utama"><div className="brand"><span><Icon n="scan" s={24} /></span>QualityCheckAI</div>
        {menu.map(([name, l]) => <div key={name} className="grp" role="group" aria-label={name}><p aria-hidden="true">{name}</p>{l.map(([k, t, i]) => <a key={k} href={`#/${k}`} aria-current={k === act ? 'page' : undefined}><Icon n={i} s={20} />{t}{badge[k] > 0 && <em>{badge[k]}</em>}</a>)}</div>)}
        <div className="sys"><div><span className="dot" style={{ background: `var(--${off || !on ? 'cek' : 'ok'})` }} />{s.cameras.length ? <><b>{on} dari {s.cameras.length} kamera</b><br /><span className="muted">{off ? `${off} kamera mati` : 'Semua menyala'}</span></> : <b>Belum ada kamera</b>}</div><div className="muted">{user.name}, {user.role}<br /><button onClick={leave}>Keluar</button>{!LOCAL && <><br /><button onClick={() => setPw(true)}>Ganti kata sandi</button></>}</div></div></nav>
      <main>{!ses.online && <div className="card bad" role="alert"><div className="pad"><b>Sambungan ke server terputus</b><p className="muted">Gambar dan data di layar ini tidak bergerak. Sedang mencoba menyambung lagi.</p></div></div>}{!opens(user, act) ? <div className="card"><div className="pad"><h1>Menu {label} tidak dibuka untuk {user.role}</h1><p className="muted">Kalau kamu perlu menu ini, minta Admin mengubah peranmu.</p><div><Btn kind="main" onClick={() => go('/live')}>Buka Live</Btn></div></div></div> : !s.jobs.length && ['live', 'kamera', 'keputusan', 'riwayat', 'master', 'posisi', 'operator'].includes(act) ? <div className="card"><div className="pad"><h1>Belum ada job di area kamu</h1><p className="muted">Admin mengatur daftar job untuk tiap area di menu Pengguna.</p></div></div> : SCREENS[page](r[1], r[2])}</main>
      {note}{pw && <PasswordModal onClose={() => setPw(false)} />}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
