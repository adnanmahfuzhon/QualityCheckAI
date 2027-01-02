import { useEffect, useRef, useState } from 'react'
import { useStore, jobOf, me, saveSeg, sendMaster, getVideo } from '../store.js'
import { can, masterSteps, annotationIssues, HANDS, dtk } from '../logic.js'
import { Page, Btn, Status, Select, Input, Camera, Icon } from '../ui.jsx'
import { usePlayer } from '../player.jsx'
import { Stage, PlayBar, Timeline, Help, UndoBtns, useKeys, useUndo } from '../editor.jsx'
import { BoxLayer } from './label.jsx'
import { whenText } from './monitor.jsx'
import { sameArea } from '../tracker.js'
import { suggestAreas } from '../pose/suggest.js'
import { go, toast } from '../nav.js'

const KEYS = [['Spasi', 'Putar atau jeda'], ['Enter', 'Langkah ini selesai di sini, langkah berikutnya langsung mulai'], ['I', 'Langkah mulai di sini'], ['O', 'Langkah selesai di sini'], ['← / →', 'Geser 0,1 detik'], ['Shift+← / Shift+→', 'Geser 1 detik'], ['↑ / ↓', 'Langkah sebelumnya atau berikutnya'], ['C', 'Pakai area langkah sebelumnya'], ['A', 'Sarankan area langkah ini dari gerakan tangan'], ['Delete', 'Hapus area langkah ini'], ['Ctrl+Z / Ctrl+Shift+Z', 'Urungkan atau ulangi'], ['?', 'Tampilkan daftar ini']]

export function Annotate({ id }) {
  const s = useStore(), m = s.masters.find((x) => x.id === id)
  if (!m || m.status !== 'draft') return <Page icon="list" title="Draf tidak ditemukan" sub="Anotasi ini sudah dikirim atau tidak ada." right={<Btn onClick={() => go('/master/standar')}>Kembali ke master standar</Btn>} />
  return <Form key={id} s={s} m={m} />
}
function Form({ s, m }) {
  const job = jobOf(m.jobId), steps = masterSteps(job, m), ok = can(me(s), 'anotasi'), p = usePlayer(m.id, m.dur), h = useUndo()
  const [i, setI] = useState(() => Math.max(0, m.segs.findIndex((g) => g.e == null))), [sel, setSel] = useState(null), [busy, setBusy] = useState('')
  const stop = useRef(false), list = useRef(), segs = m.segs, g = segs[i], n = segs.length
  const issues = annotationIssues(segs, steps), timed = segs.filter((x) => x.s != null && x.e != null).length, areas = segs.filter((x) => x.area).length
  useEffect(() => () => { stop.current = true }, [])
  useEffect(() => { const l = list.current, c = l?.children[i]; if (c) l.scrollTop = c.offsetTop - l.offsetTop - 56 }, [i])
  /** Semua perubahan lewat sini supaya bisa diurungkan. l: [[k, patch], ...] */
  const edit = (l) => { const old = l.map(([k, x]) => [k, Object.fromEntries(Object.keys(x).map((f) => [f, segs[k][f] ?? null]))]), put = (q) => q.forEach(([k, x]) => saveSeg(m.id, k, x)); put(l); h.push({ undo: () => put(old), redo: () => put(l) }) }
  const now = () => Math.round(p.t * 10) / 10
  const pick = (k, move = true) => { if (k < 0 || k >= n) return; setI(k); setSel(null); if (move && segs[k].s != null) p.seek(segs[k].s) }
  const start = () => { const t = now(); edit([[i, { s: t, ...(g.e != null && g.e <= t && { e: null }) }]]) }
  const from = () => g.s ?? (i ? segs[i - 1].e : 0) ?? 0
  const end = () => { const t = now(); if (t <= from()) return toast('Putar video dulu. Langkah ini belum berjalan.'); edit([[i, { s: from(), e: t }]]) }
  const next = () => {
    const t = now(), f = from()
    if (t <= f) return toast('Putar video dulu. Langkah ini belum berjalan.')
    edit([[i, { s: f, e: t }], ...(i < n - 1 && segs[i + 1].e == null ? [[i + 1, { s: t }]] : [])])
    if (i < n - 1) { setI(i + 1); setSel(null) } else { p.nudge(0); toast('Semua langkah sudah diberi waktu') }
  }
  const copy = () => { const a = segs.slice(0, i).findLast((x) => x.area)?.area; if (a) { edit([[i, { area: a }]]); setSel(0) } }
  const suggest = async (l) => {
    if (!p.url) return toast('Saran area butuh rekaman video asli')
    if (!l.length) return toast('Beri waktu mulai dan selesai dulu')
    stop.current = false
    const found = [], bad = []
    try {
      setBusy('Menyiapkan AI...')
      await suggestAreas(await getVideo(m.id), l.map((k) => ({ k, ...segs[k] })), { stop: () => stop.current, onArea: (k, a) => { (a ? found : bad).push(a ? [k, { area: a }] : k + 1); setBusy(`Membaca gerakan tangan, langkah ${found.length + bad.length} dari ${l.length}`) } })
      if (found.length) edit(found)
      toast(`${found.length} area disarankan, periksa lagi sebelum dikirim.${bad.length ? ` Tangan tidak jelas di langkah ${bad.slice(0, 8).join(', ')}.` : ''}`)
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  const off = !ok || !!busy, k = (f) => (off ? () => {} : f)
  useKeys({ Space: p.toggle, Enter: k(next), I: k(start), O: k(end), ArrowLeft: () => p.nudge(-0.1), ArrowRight: () => p.nudge(0.1), 'Shift+ArrowLeft': () => p.nudge(-1), 'Shift+ArrowRight': () => p.nudge(1), ArrowUp: () => pick(i - 1), ArrowDown: () => pick(i + 1), C: k(copy), A: k(() => suggest(g.e != null ? [i] : [])), Delete: k(() => g.area && edit([[i, { area: null }]])), 'Ctrl+Z': () => h.undo?.(), 'Ctrl+Shift+Z': () => h.redo?.(), 'Ctrl+Y': () => h.redo?.() })
  const missing = segs.map((x, j) => (x.s != null && x.e != null && !x.area ? j : -1)).filter((j) => j >= 0)
  return (
    <Page icon="list" title={`Anotasi ${job.name}`} sub={`${m.model}. ${timed} dari ${n} langkah punya waktu, ${areas} punya area`} right={<><UndoBtns h={h} /><Help list={KEYS} /><Btn onClick={() => { toast('Draf disimpan'); go('/master/standar') }}>Simpan draf</Btn><Btn kind="main" disabled={!!issues.length || off} title={issues[0]} onClick={async () => { if (await sendMaster(m.id)) { toast('Dikirim ke GL'); go('/master/standar') } }}>Kirim ke GL</Btn></>}>
      <div className="ed">
        <div className="ed-main">
          <Stage tip={g.area ? null : g.e == null ? `Putar video, tekan "Selesai, lanjut" tiap langkah selesai` : `Geser di gambar untuk membuat area langkah ${i + 1}`}>
            <Camera src={p.video} skeleton={!p.url} label="Video anotasi, geser untuk menggambar area kerja">
              <BoxLayer boxes={g.area ? [{ ...g.area, label: 'a' }] : []} names={{ a: `Area langkah ${i + 1}` }} label="a" sel={sel} setSel={setSel} disabled={off} onChange={(l) => { const b = l.at(-1); edit([[i, { area: b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null }]]); setSel(b ? 0 : null) }} /></Camera></Stage>
          <PlayBar p={p} dur={m.dur} />
          <Timeline segs={segs} dur={m.dur} p={p} cur={i} onPick={pick} disabled={off} onEdge={(q, x) => edit([[q, x]])}><Btn kind="main" disabled={off} onClick={next} title="Enter">{i < n - 1 ? 'Selesai, lanjut' : 'Selesai'}</Btn><Btn disabled={off} onClick={start} title="I">Mulai di sini</Btn></Timeline>
        </div>
        <aside className="ed-side card">
          {m.note && <div className="pad"><Status k="cek">Dikembalikan GL</Status><p>{m.note}</p></div>}
          <div className="ed-tools"><Btn disabled={off || !missing.length} onClick={() => suggest(missing)}>{missing.length ? `Sarankan ${missing.length} area` : 'Sarankan area'}</Btn><span className="small muted">{busy || 'Dari gerakan tangan di video'}</span>{busy && <button className="link" onClick={() => { stop.current = true }}>Hentikan</button>}</div>
          <ol className="ed-list" ref={list}>{steps.map((x, q) => { const a = segs[q], on = q === i, t = a.e != null, good = t && a.area; return <li key={q} className={on ? 'on' : ''}>
            <button type="button" className="ed-row" aria-expanded={on} onClick={() => pick(q)}><span className={`no ${good ? 'ok' : ''}`}>{good ? <Icon n="ok" s={16} w={3} /> : q + 1}</span><span><b>{x.name}</b><span className="small muted">{t ? `${dtk(a.s)} sampai ${dtk(a.e)}, lama ${dtk(a.e - a.s)} dtk` : a.s != null ? `Mulai ${dtk(a.s)}, belum selesai` : 'Belum ada waktu'}{t && !a.area ? '. Belum ada area' : ''}</span></span></button>
            {on && <div className="ed-set">
              <div className="row tight"><button type="button" className="mini" disabled={off || !segs.slice(0, i).some((y) => y.area)} onClick={copy} title="C">Area sebelumnya</button><button type="button" className="mini" disabled={off || !t} onClick={() => suggest([i])} title="A">Sarankan area</button><button type="button" className="mini" disabled={off || !a.area} onClick={() => edit([[i, { area: null }]])} title="Delete">Hapus area</button></div>
              <details><summary>Aturan: {whenText(a, s.labels)}</summary><div className="gap" style={{ gap: 10, paddingTop: 8 }}>
              <Select label="Tangan yang wajib masuk area" value={a.hand} onChange={(hand) => edit([[i, { hand }]])} disabled={off} options={Object.entries(HANDS)} />
              <Select label="AI mulai mengecek" value={a.when || 'tangan'} disabled={off} onChange={(when) => edit([[i, { when, ...(when === 'objek' && !a.obj && { obj: (s.labels.find((l) => l.id === 'l4') || s.labels[0]).id }) }]])} options={[['tangan', 'Saat tangan masuk area'], ['objek', 'Saat objek ada di area'], ['urut', 'Langsung sesudah langkah sebelumnya']]} />
              {a.when === 'objek' && <Select label="Objek yang ditunggu" value={a.obj} disabled={off} onChange={(obj) => edit([[i, { obj }]])} options={s.labels.map((l) => [l.id, l.name])} />}
              <div className="g2" style={{ gap: 10 }}><Num label="Minimal di area (dtk)" v={a.minSec} min={0.1} disabled={off} onSave={(minSec) => edit([[i, { minSec }]])} /><Num label="Target waktu (dtk)" v={a.target} min={0.5} disabled={off} onSave={(target) => edit([[i, { target }]])} /></div></div></details>
              {sameArea(segs).includes(i) && <p className="small muted">Areanya hampir sama dengan langkah sebelumnya, jadi AI sulit tahu kapan pindah. Pakai pemicu objek kalau bisa.</p>}</div>}</li> })}</ol>
          {issues.length > 0 && <p className="small muted ed-foot">Belum bisa dikirim. {issues[0]}{issues.length > 1 ? `, dan ${issues.length - 1} hal lagi` : ''}.</p>}
        </aside>
      </div>
    </Page>
  )
}
/** Angka disimpan saat selesai mengetik, bukan setiap huruf. */
function Num({ label, v, min, onSave, disabled }) {
  const [x, setX] = useState(String(v))
  useEffect(() => setX(String(v)), [v])
  return <Input label={label} type="number" min={min} step="0.1" value={x} disabled={disabled} onChange={setX} onBlur={() => { if (+x >= min && +x !== v) onSave(+x); else setX(String(v)) }} />
}
