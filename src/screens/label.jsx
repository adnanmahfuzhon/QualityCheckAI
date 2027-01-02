import { useEffect, useRef, useState } from 'react'
import { useStore, jobOf, me, saveBoxes, addLabel, renameLabel, removeLabel, getVideo, getModel, putModel, removeModel, removeClip, detectorOf } from '../store.js'
import { can, dtk, isMaster } from '../logic.js'
import { look, Page, Card, Icon, Btn, Status, Select, Input, Camera, Table, Modal, tgl } from '../ui.jsx'
import { usePlayer } from '../player.jsx'
import { Stage, PlayBar, Help, UndoBtns, useKeys, useUndo } from '../editor.jsx'
import { detect, inspect, BUILTIN } from '../yolo/index.js'
import { accepted, build } from '../dataset.js'
import { loadSample, openVideo, seekTo, jpg } from '../frames.js'
import { go, toast } from '../nav.js'

const r1 = (t) => Math.round(t * 10) / 10
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const pct = (b) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })
const tagPos = (b) => `${b.y < 0.06 ? 'in' : ''} ${b.x > 0.82 ? 'r' : ''}`
const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / (a.w * a.h + b.w * b.h - w * h) : 0 }
/** Saran YOLO baru menggantikan saran lama. Kotak yang sudah diterima tidak disentuh. */
function suggest(boxes, found, labels) {
  const keep = accepted({ boxes }), byName = new Map(labels.map((l) => [l.name.toLowerCase(), l.id])), add = []
  for (const f of found) {
    const label = byName.get(f.label.toLowerCase())
    if (label && f.w > 0.005 && f.h > 0.005 && !keep.some((k) => k.label === label && overlap(k, f) > 0.6)) add.push({ label, x: f.x, y: f.y, w: Math.min(f.w, 1 - f.x), h: Math.min(f.h, 1 - f.y), draft: true, score: +f.score.toFixed(2) })
  }
  return [...keep, ...add].slice(0, 100)
}

/** Menggambar, menggeser, dan mengubah ukuran kotak di atas gambar. */
export function BoxLayer({ boxes, names, label, sel, setSel, onChange, disabled }) {
  const root = useRef(), [drag, setDrag] = useState(null)
  const at = (e) => { const b = root.current.getBoundingClientRect(); return { x: clamp((e.clientX - b.left) / b.width, 0, 1), y: clamp((e.clientY - b.top) / b.height, 0, 1) } }
  const calc = (d, p) => {
    if (d.kind === 'move') return { ...d.box, x: clamp(d.box.x + p.x - d.p.x, 0, 1 - d.box.w), y: clamp(d.box.y + p.y - d.p.y, 0, 1 - d.box.h) }
    const a = d.kind === 'new' ? d.p : { x: d.corner.includes('w') ? d.box.x + d.box.w : d.box.x, y: d.corner.includes('n') ? d.box.y + d.box.h : d.box.y }
    return { ...d.box, x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(a.x - p.x), h: Math.abs(a.y - p.y) }
  }
  const down = (e) => {
    if (disabled || e.button > 0) return
    const p = at(e), hit = e.target.closest('[data-i]'), i = hit ? +hit.dataset.i : null
    root.current.setPointerCapture(e.pointerId)
    root.current.focus({ preventScroll: true })
    e.preventDefault()
    if (i === null) { setSel(null); setDrag({ kind: 'new', p, now: p, box: { label } }) } else { setSel(i); setDrag({ kind: e.target.dataset.c ? 'size' : 'move', corner: e.target.dataset.c, i, p, now: p, box: boxes[i] }) }
  }
  const up = () => {
    if (!drag) return
    const b = calc(drag, drag.now), moved = Math.hypot(drag.now.x - drag.p.x, drag.now.y - drag.p.y) > 0.003
    setDrag(null)
    if (!moved || b.w < 0.008 || b.h < 0.008) return
    const { draft, score, ...ok } = b // kotak yang digeser orang berarti sudah diperiksa
    if (drag.kind === 'new') { onChange([...boxes, ok]); setSel(boxes.length) } else onChange(boxes.map((x, k) => (k === drag.i ? ok : x)))
  }
  const key = (e) => {
    if (sel == null || !boxes[sel] || disabled) return
    const b = boxes[sel], s = e.shiftKey ? 0.02 : 0.003, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') { onChange(boxes.filter((_, k) => k !== sel)); setSel(null) } else if (e.key === 'Escape') setSel(null)
    else if (d) { const { draft, score, ...ok } = b; onChange(boxes.map((x, k) => (k === sel ? { ...ok, x: clamp(b.x + d[0], 0, 1 - b.w), y: clamp(b.y + d[1], 0, 1 - b.h) } : x))) } else return
    e.preventDefault()
  }
  const show = boxes.map((b, i) => (drag?.i === i ? calc(drag, drag.now) : b))
  // kotak kecil di atas kotak besar supaya tetap bisa dipilih, kotak terpilih paling atas
  const order = show.map((b, i) => [b, i]).sort((a, b) => (a[1] === sel) - (b[1] === sel) || b[0].w * b[0].h - a[0].w * a[0].h)
  return <div ref={root} className="bxs" tabIndex="0" role="application" aria-label="Gambar kotak dengan menggeser. Kotak terpilih bisa digeser dengan panah dan dihapus dengan Delete." onPointerDown={down} onPointerMove={(e) => drag && setDrag({ ...drag, now: at(e) })} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={key}>
    {order.map(([b, i]) => <div key={i} data-i={i} className={`bx ${i === sel ? 'sel' : ''} ${b.draft ? 'draft' : ''}`} style={pct(b)}><span className={tagPos(b)}>{names[b.label] || '-'}{b.draft ? ` ${Math.round(b.score * 100)}%?` : ''}</span>{i === sel && !disabled && ['nw', 'ne', 'sw', 'se'].map((c) => <i key={c} data-i={i} data-c={c} className={c} />)}</div>)}
    {drag?.kind === 'new' && <div className="bx sel" style={pct(calc(drag, drag.now))} />}
  </div>
}

export function Boxes({ id }) {
  const s = useStore(), m = s.masters.find((x) => x.id === id)
  if (!m || m.status === 'hapus') return <Page icon="list" title="Rekaman tidak ditemukan" right={<Btn onClick={() => go('/master/latih')}>Kembali</Btn>} />
  return <BoxesForm s={s} m={m} />
}
function BoxesForm({ s, m }) {
  const p = usePlayer(m.id, m.dur), ok = can(me(s), 'anotasi'), job = jobOf(m.jobId), det = detectorOf(s, m.jobId)
  const [label, setLabel] = useState(s.labels[0].id), [sel, setSel] = useState(null), [busy, setBusy] = useState(''), [edit, setEdit] = useState(false), [err, setErr] = useState('')
  const stop = useRef(false), h = useUndo()
  useEffect(() => () => { stop.current = true }, [])
  const t = Math.min(r1(p.t), Math.floor(m.dur * 10) / 10), frames = s.marks.filter((x) => x.masterId === m.id && x.boxes.length).sort((a, b) => a.t - b.t)
  const boxes = s.marks.find((x) => x.id === `${m.id}@${t}`)?.boxes || [], names = Object.fromEntries(s.labels.map((l) => [l.id, l.name]))
  const drafts = boxes.filter((b) => b.draft).length, before = frames.filter((f) => f.t < t).at(-1)
  const cur = s.labels.some((l) => l.id === label) ? label : s.labels[0].id
  const save = (b, at = t) => saveBoxes(m.id, at, b), jump = (x) => { setSel(null); p.seek(r1(clamp(x, 0, m.dur))) }
  const image = async () => { if (!p.url && !look.sample) throw new Error('Rekaman ini tidak punya video di perangkat ini.'); return p.url ? p.ref.current : loadSample() }
  const run = async (f) => { setErr(''); setSel(null); stop.current = false; try { await f() } catch (e) { setErr(e.message) } setBusy('') }
  const one = () => run(async () => {
    setBusy('YOLO membaca gambar...')
    const r = await detect(await image(), det, getModel), next = suggest(boxes, r.boxes, s.labels), n = next.filter((b) => b.draft).length
    if (n || drafts) await save(next)
    toast(n ? `YOLO menyarankan ${n} kotak` : 'YOLO tidak menemukan kotak baru di gambar ini')
  })
  const all = () => run(async () => {
    const step = Math.max(1, Math.ceil(m.dur / 120)), list = []
    for (let x = 0; x < m.dur; x += step) list.push(r1(x))
    let n = 0, k = 0
    const v = await openVideo(await getVideo(m.id))
    try {
      for (const x of list) {
        if (stop.current) break
        setBusy(`YOLO membaca gambar ${++k} dari ${list.length}`)
        await seekTo(v, x)
        const old = s.marks.find((y) => y.id === `${m.id}@${x}`)?.boxes || [], r = await detect(v, det, getModel), next = suggest(old, r.boxes, s.labels), a = next.filter((b) => b.draft).length
        if (a) { n += a; await save(next, x) }
      }
    } finally { URL.revokeObjectURL(v.src) }
    toast(`YOLO menyarankan ${n} kotak. Periksa sebelum diterima.`)
  })
  const accept = (b) => { const { draft, score, ...x } = b; return x }
  const lock = !ok || !!busy || p.play
  // setiap perubahan kotak di satu gambar bisa diurungkan
  const put = (b, at = t) => { const old = s.marks.find((x) => x.id === `${m.id}@${at}`)?.boxes || []; save(b, at); h.push({ undo: () => { setSel(null); save(old, at); p.seek(at) }, redo: () => { save(b, at); p.seek(at) } }) }
  const repeat = () => { if (!before) return toast('Belum ada kotak di gambar sebelumnya'); put([...boxes, ...before.boxes.filter((b) => !b.draft)].slice(0, 100)); toast('Kotak disalin') }
  const choose = (id) => { setLabel(id); if (sel != null && boxes[sel]) put(boxes.map((b, k) => (k === sel ? { ...accept(b), label: id } : b))) }
  const go1 = (d) => jump(Math.round((t + d) * 10) / 10), on = (f) => () => { if (!lock) f() }, active = sel != null && boxes[sel] ? boxes[sel].label : cur
  const okAll = () => drafts && put(boxes.map(accept)), frame = (d) => { const f = d < 0 ? before : frames.find((x) => x.t > t); if (f) jump(f.t) }
  useKeys({ Space: () => !busy && p.toggle(), ArrowLeft: () => go1(-0.5), ArrowRight: () => go1(0.5), 'Shift+ArrowLeft': () => frame(-1), 'Shift+ArrowRight': () => frame(1), R: on(repeat), Y: on(one), Enter: on(okAll), 'Ctrl+Z': () => h.undo?.(), 'Ctrl+Shift+Z': () => h.redo?.(), 'Ctrl+Y': () => h.redo?.(), ...Object.fromEntries(s.labels.slice(0, 9).map((l, k) => [String(k + 1), on(() => choose(l.id))])) })
  return (
    <Page icon="list" title={`Kotak objek ${job.name}`} sub={`${m.name || 'Master standar'}, ${m.model}, ${frames.length} gambar berisi kotak`} right={<><UndoBtns h={h} /><Help list={KEYS} />{isMaster(m) && <Btn onClick={() => go(m.status === 'draft' ? `/anotasi/${m.id}` : `/review/${m.id}`)}>Langkah dan area</Btn>}<Btn kind="main" onClick={() => go('/master/latih')}>Selesai</Btn></>}>
      <div className="ed">
        <div className="ed-main">
          <Stage tip={boxes.length ? null : 'Pilih label di kanan, lalu geser di gambar'}><Camera src={p.video} skeleton={false} label={`Gambar di detik ${dtk(t)}`}><BoxLayer boxes={boxes} names={names} label={cur} sel={sel} setSel={setSel} onChange={put} disabled={lock} /></Camera></Stage>
          <PlayBar p={{ ...p, t, nudge: go1 }} dur={m.dur} step={0.5} big={5} disabled={!!busy}><span className="grow" />{ok && <><Btn disabled={lock || !before} onClick={repeat} title="R">Ulangi kotak sebelumnya</Btn><Btn kind="main" icon="scan" disabled={lock} onClick={one} title="Y">Bantu dengan YOLO</Btn></>}</PlayBar>
          <div><div className="marks">{frames.map((f) => <button key={f.id} type="button" className={f.t === t ? 'cur' : f.boxes.some((b) => b.draft) ? 'draft' : ''} style={{ left: `${(f.t / m.dur) * 100}%` }} aria-label={`Gambar detik ${dtk(f.t)}, ${f.boxes.length} kotak`} onClick={() => jump(f.t)} />)}</div>
            <input type="range" min="0" max={m.dur} step="0.1" value={p.t} disabled={!!busy} onChange={(e) => jump(+e.target.value)} aria-label="Posisi video" aria-valuetext={`${dtk(p.t)} detik`} /></div>
          {busy && <div className="row" role="status"><b>{busy}</b>{/dari/.test(busy) && <Btn onClick={() => { stop.current = true }}>Hentikan</Btn>}</div>}{err && <p className="err" role="alert">{err}</p>}
        </div>
        <aside className="ed-side card">
          <header className="ed-h"><h2>Label</h2>{ok && <button type="button" className="link" onClick={() => setEdit(true)}>Atur label</button>}</header>
          <div className="ed-labels" role="group" aria-label="Label untuk kotak baru">{s.labels.map((l, k) => { const c = boxes.filter((b) => b.label === l.id).length; return <button key={l.id} type="button" aria-pressed={active === l.id} disabled={!ok} onClick={() => choose(l.id)}>{k < 9 ? <kbd>{k + 1}</kbd> : <span />}<span>{l.name}</span>{c > 0 && <b className="num">{c}</b>}</button> })}</div>
          <header className="ed-h"><h2>Kotak di gambar ini</h2><span className="small muted">{boxes.length}</span></header>
          {boxes.length ? <ul className="bl ed-list">{boxes.map((b, i) => <li key={i} className={i === sel ? 'on' : ''}><button type="button" className="link" onClick={() => setSel(i)}>{names[b.label]}</button><span className="small muted grow">{b.draft ? `Saran, ${Math.round(b.score * 100)}%` : ''}</span>{ok && <>{b.draft && <button type="button" className="ib" disabled={lock} aria-label={`Terima ${names[b.label]}`} onClick={() => put(boxes.map((x, k) => (k === i ? accept(x) : x)))}><Icon n="ok" /></button>}<button type="button" className="ib" disabled={lock} aria-label={`Hapus ${names[b.label]}`} onClick={() => { setSel(null); put(boxes.filter((_, k) => k !== i)) }}><Icon n="tutup" /></button></>}</li>)}</ul> : <p className="small muted ed-list" style={{ padding: '0 16px' }}>Belum ada kotak.</p>}
          <div className="ed-foot">{ok && drafts > 0 && <div className="row"><Btn kind="main" disabled={lock} onClick={okAll} title="Enter">Terima {drafts} saran</Btn><Btn disabled={lock} onClick={() => { setSel(null); put(accepted({ boxes })) }}>Buang saran</Btn></div>}
            {ok && p.url && <button type="button" className="link" disabled={lock} onClick={all}>Jalankan YOLO untuk seluruh video</button>}<p className="small muted">{det ? `${det.name} mengenal ${det.names.join(', ')}.` : 'YOLO bawaan hanya mengenal operator, badan mobil, dan botol.'}</p></div>
        </aside></div>
      {edit && <LabelEditor s={s} onClose={() => setEdit(false)} />}
    </Page>
  )
}
const KEYS = [['1 / 9', 'Pilih label, atau ganti label kotak terpilih'], ['Spasi', 'Putar atau jeda'], ['← / →', 'Geser 0,5 detik'], ['Shift+← / Shift+→', 'Ke gambar berkotak sebelumnya atau berikutnya'], ['R', 'Ulangi kotak dari gambar sebelumnya'], ['Y', 'Minta saran YOLO'], ['Enter', 'Terima semua saran'], ['Delete', 'Hapus kotak terpilih'], ['Ctrl+Z / Ctrl+Shift+Z', 'Urungkan atau ulangi'], ['?', 'Tampilkan daftar ini']]
function LabelEditor({ s, onClose }) {
  const [name, setName] = useState('')
  return <Modal title="Atur label" onClose={onClose}><div className="gap">{s.labels.map((l) => { const n = s.marks.reduce((a, m) => a + m.boxes.filter((b) => b.label === l.id).length, 0); return <div key={l.id} className="row" style={{ flexWrap: 'nowrap', alignItems: 'end' }}><div className="grow"><Input label={`${n} kotak`} aria-label={`Nama label ${l.name}`} defaultValue={l.name} onChange={() => {}} onBlur={async (e) => { const v = e.target.value.trim(), el = e.target; if (v !== l.name && !(v && (await renameLabel(l.id, v)))) el.value = l.name }} /></div><button type="button" className="ib" aria-label={`Hapus label ${l.name}`} disabled={n > 0 || s.labels.length < 2} onClick={() => removeLabel(l.id)}><Icon n="tutup" /></button></div> })}
    <form onSubmit={async (e) => { e.preventDefault(); if (await addLabel(name)) setName('') }}><Input label="Label baru" value={name} onChange={setName} required maxLength={40} placeholder="Contoh: Kabel" /><button className="btn b-main" disabled={!name.trim()}>Tambah label</button></form></div></Modal>
}

/* ---------- Tab Data latih ---------- */
const CUKUP = 50
export function TrainData() {
  const s = useStore(), user = me(s), ok = can(user, 'anotasi'), [busy, setBusy] = useState(''), [del, setDel] = useState(null)
  const imgs = s.marks.map((m) => ({ ...m, boxes: accepted(m) })).filter((m) => m.boxes.length), wait = s.marks.reduce((a, m) => a + m.boxes.filter((b) => b.draft).length, 0)
  const download = async () => {
    if (window.self !== window.top) return toast('Unduhan diblokir di halaman pratinjau.')
    try {
      const out = [], by = Map.groupBy(imgs, (x) => x.masterId)
      let k = 0
      for (const [id, list] of by) {
        const blob = await getVideo(id)
        if (!blob && !look.sample) continue
        const src = blob ? await openVideo(blob) : await loadSample()
        try {
          for (const x of list) { setBusy(`Menyiapkan gambar ${++k} dari ${imgs.length}`); if (blob) await seekTo(src, x.t); out.push({ file: `${id}_${String(Math.round(x.t * 10)).padStart(6, '0')}.jpg`, boxes: x.boxes, ...(await jpg(src)) }) }
        } finally { if (blob) URL.revokeObjectURL(src.src) }
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(build(out, s.labels)); a.download = 'data-latih-qualitycheckai.zip'; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      toast('Data latih diunduh')
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  const clips = s.masters.filter((m) => m.status === 'latih' || isMaster(m) || imgs.some((x) => x.masterId === m.id)).sort((a, b) => b.at - a.at)
  return <>
    <Table cols={[{ t: 'Rekaman' }, { t: 'Job' }, { t: 'Model' }, { t: 'Lama', num: 1 }, { t: 'Gambar berkotak', num: 1 }, { t: 'Ditambahkan' }, {}]} rows={clips.map((m) => ({ key: m.id, cells: [m.name || 'Master standar', jobOf(m.jobId).name, m.model, `${dtk(m.dur)} dtk`, imgs.filter((x) => x.masterId === m.id).length, <>{tgl(m.at)}<div className="small muted">{m.by}</div></>, <span className="row" style={{ flexWrap: 'nowrap' }}><button className="link" style={{ whiteSpace: 'nowrap' }} onClick={() => go('/kotak/' + m.id)}>Kotak objek</button>{ok && m.status === 'latih' && <button className="link" onClick={() => setDel(m)}>Hapus</button>}</span>] }))} />
    <div className="g2"><Card title="Dari rekaman ke model baru" icon="list"><ol className="steps">
      <li><span className="no">1</span><div><b>Kotakkan objek di rekaman</b><div className="small muted">{imgs.length} gambar siap{wait ? `, ${wait} saran YOLO belum diperiksa` : ''}</div></div></li>
      <li><span className="no">2</span><div><b>Unduh data latih</b><div className="small muted">{busy || 'Gambar dan kotaknya dalam satu berkas ZIP'}</div></div><Btn disabled={!ok || !imgs.length || !!busy} onClick={download}>Unduh</Btn></li>
      <li><span className="no">3</span><div><b>Latih di PC dengan GPU</b><div className="small muted">Pelatihan tidak berjalan di browser</div></div><a className="btn b-second" href={GUIDE} target="_blank" rel="noreferrer">Buka panduan</a></li>
      <li><span className="no">4</span><div><b>Admin memasang model barunya</b><div className="small muted">Di menu Model AI, tab Model YOLO</div></div></li></ol></Card>
      <Card title="Jumlah kotak per label" icon="grid"><div className="prev"><Table cols={[{ t: 'Label' }, { t: 'Kotak', num: 1 }, { t: 'Gambar', num: 1 }, { t: 'Status' }]} rows={s.labels.map((l) => { const n = imgs.reduce((a, m) => a + m.boxes.filter((b) => b.label === l.id).length, 0), g = imgs.filter((m) => m.boxes.some((b) => b.label === l.id)).length; return { key: l.id, cells: [l.name, n, g, <Status k={n >= CUKUP ? 'ok' : 'off'}>{!n ? 'Belum ada' : n < CUKUP ? 'Masih sedikit' : 'Bisa dicoba'}</Status>] } })} /></div>
        <div className="pad"><p className="small muted">"Bisa dicoba" berarti minimal {CUKUP} kotak, patokan awal saja.</p></div></Card></div>
    {del && <Modal title="Hapus rekaman ini?" onClose={() => setDel(null)}><p>{del.name} dan semua kotaknya dihapus. Tindakan ini tidak bisa dibatalkan.</p><div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}><Btn onClick={() => setDel(null)}>Batal</Btn><Btn kind="ng" onClick={async () => { if (await removeClip(del.id)) toast('Rekaman dihapus'); setDel(null) }}>Hapus</Btn></div></Modal>}
  </>
}
const GUIDE = 'https://github.com/adnanmahfuzhon/QualityCheckAI/tree/main/training'

/* ---------- Menu Model AI, tab Model YOLO ---------- */
export function Detectors() {
  const s = useStore(), [put, setPut] = useState(false), [cur, setCur] = useState('bawaan'), det = s.detectors.find((d) => d.id === cur) || null
  const used = (id) => s.cameras.filter((c) => c.aiId === id).map((c) => c.name).join(', ')
  return <>
    <Table cols={[{ t: 'Model' }, { t: 'Yang dikenali' }, { t: 'Dipasang' }, { t: 'Dipakai kamera' }, {}]} rows={[{ id: 'bawaan', name: BUILTIN.name, names: ['Operator', 'Badan mobil', 'Botol'] }, ...s.detectors].map((d) => ({ key: d.id, cells: [d.name, d.names.join(', '), d.at ? <>{tgl(d.at)}<div className="small muted">{d.by}</div></> : 'Sejak awal', used(d.id) || '-', d.at && !used(d.id) ? <button className="link" onClick={async () => { if (await removeModel(d.id)) toast('Model dihapus') }}>Hapus</button> : ''] }))} />
    <div className="row"><Btn kind="main" onClick={() => setPut(true)}>Pasang model baru</Btn><a className="btn b-second" href={GUIDE} target="_blank" rel="noreferrer">Panduan melatih</a><span className="muted">Setelah dipasang, pilih modelnya di tab Mapping.</span></div>
    <TryYolo s={s} det={det} pick={s.detectors.length > 0 && <Select label="Model yang dicoba" value={cur} onChange={setCur} options={[['bawaan', BUILTIN.name], ...s.detectors.map((d) => [d.id, d.name])]} />} />
    {put && <ModelForm s={s} onClose={() => setPut(false)} />}
  </>
}
function ModelForm({ s, onClose }) {
  const [file, setFile] = useState(null), [names, setNames] = useState(s.labels.map((l) => l.name).join('\n')), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    const l = names.split('\n').map((x) => x.trim()).filter(Boolean)
    try {
      const i = await inspect(file).catch((x) => { throw new Error(`Berkas ini tidak bisa dibaca sebagai model YOLOX. ${x.message}`.slice(0, 200)) })
      if (i.kelas !== l.length) throw new Error(`Model ini punya ${i.kelas} kelas, tetapi nama kelasnya ada ${l.length}.`)
      if (await putModel(file, { name: file.name.slice(0, 120), names: l })) { toast('Model dipasang'); onClose() }
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return <Modal title="Pasang model hasil latihan" onClose={onClose}><form onSubmit={save}><label className="field"><span>Berkas model (.onnx)</span><input type="file" accept=".onnx" required onChange={(e) => setFile(e.target.files[0])} /></label>
    <label className="field"><span>Nama kelas, satu per baris</span><textarea rows="7" value={names} onChange={(e) => setNames(e.target.value)} required /><small>Salin dari kelas.txt di data latih. Urutannya harus sama.</small></label>{err && <p className="err" role="alert">{err}</p>}
    <div className="row"><button className="btn b-main" disabled={busy || !file}>{busy ? 'Memeriksa model...' : 'Pasang'}</button></div></form></Modal>
}
function TryYolo({ det, pick }) {
  const [src, setSrc] = useState(''), [r, setR] = useState(null), [err, setErr] = useState(''), vid = useRef()
  useEffect(() => {
    if (!src) return
    let on = true, stream
    setR(null); setErr('')
    ;(async () => {
      try {
        if (src === 'contoh') { const x = await detect(await loadSample(), det, getModel); if (on) setR(x); return }
        if (!navigator.mediaDevices) throw new Error('Kamera hanya bisa dipakai lewat alamat https atau localhost.')
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false }).catch(() => { throw new Error('Kamera tidak bisa dibuka. Izinkan akses kamera di browser, lalu coba lagi.') })
        if (!on) return stream.getTracks().forEach((t) => t.stop())
        vid.current.srcObject = stream
        await vid.current.play()
        while (on) { const x = await detect(vid.current, det, getModel); if (on) setR(x); await new Promise((f) => setTimeout(f, 30)) }
      } catch (e) { if (on) { setErr(e.message); setSrc('') } }
    })()
    return () => { on = false; stream?.getTracks().forEach((t) => t.stop()) }
  }, [src, det])
  return <Card title="Coba YOLO" icon="scan" right={<span className="small muted">{det?.name || BUILTIN.name}</span>}><div className="pad" style={{ paddingTop: 0 }}>
    <p className="muted">Deteksi di sini sungguhan dan berjalan di browser ini. Gambarnya tidak dikirim ke mana pun. Penilaian OK dan NG di Live belum memakai YOLO.</p>
    {pick}<div className="row"><Btn aria-pressed={src === 'contoh'} onClick={() => setSrc('contoh')}>Gambar contoh</Btn><Btn aria-pressed={src === 'kamera'} onClick={() => setSrc('kamera')}>Kamera perangkat ini</Btn>{src && <Btn onClick={() => setSrc('')}>Tutup</Btn>}{src && <span className="muted" role="status">{r ? `${r.boxes.length} objek, ${r.ms} milidetik` : 'Menyiapkan YOLO...'}</span>}</div>{err && <p className="err" role="alert">{err}</p>}
    {src && <Camera className="round try" skeleton={false} src={src === 'kamera' && <video ref={vid} muted playsInline />} label="Hasil deteksi YOLO"><div className="bxs" style={{ pointerEvents: 'none' }}>{r?.boxes.map((b, i) => <div key={i} className="bx" style={pct(b)}><span className={tagPos(b)}>{b.label} {Math.round(b.score * 100)}%</span></div>)}</div></Camera>}</div></Card>
}
