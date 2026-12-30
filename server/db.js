// Penyimpanan SQLite bawaan Node. Satu baris per data, disimpan hanya kalau berubah.
import { DatabaseSync } from 'node:sqlite'
import { cycleResult } from '../src/logic.js'
import { isOpenCycle } from '../src/core.js'

export const LISTS = ['jobs', 'cameras', 'masters', 'cycles', 'operators', 'users', 'notifs', 'marks', 'versions']
export const EMPTY = Object.fromEntries(LISTS.map((k) => [k, []]))
export const VALUES = ['rules', 'models', 'trial', 'remind', 'select', 'counter', 'henkaten', 'labels', 'detectors', 'areas', 'plants', 'manifest', 'pos', 'pending']
export const idOf = (x) => x.id ?? x.jobId

/** Beda dua keadaan data, dipakai untuk menyimpan dan untuk dikirim ke layar. */
export function diff(prev, next) {
  const out = {}
  for (const k of LISTS) {
    if (prev[k] === next[k]) continue
    const old = new Map(prev[k].map((x) => [idOf(x), x]))
    const ch = next[k].filter((x) => old.get(idOf(x)) !== x)
    if (ch.length) out[k] = ch
  }
  for (const k of VALUES) if (prev[k] !== next[k] && next[k] !== undefined) out[k] = next[k]
  return out
}

export function openDb(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS item(kind TEXT, id TEXT, at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS cycle(id TEXT PRIMARY KEY, job_id TEXT NOT NULL, model TEXT NOT NULL, operator_id TEXT, end_at INTEGER NOT NULL, result TEXT NOT NULL, open INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS cycle_job ON cycle(job_id, end_at);
    CREATE INDEX IF NOT EXISTS cycle_end ON cycle(end_at);
    CREATE INDEX IF NOT EXISTS cycle_open ON cycle(open) WHERE open=1;
    CREATE TABLE IF NOT EXISTS auth(user_id TEXT PRIMARY KEY, hash TEXT NOT NULL, must_change INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS session(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(at INTEGER NOT NULL, user_id TEXT, action TEXT NOT NULL, detail TEXT);`)
  const q = {
    kv: db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'),
    item: db.prepare('INSERT INTO item VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data'),
    cycle: db.prepare('INSERT INTO cycle VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET result=excluded.result, open=excluded.open, data=excluded.data'),
    prune: db.prepare("DELETE FROM item WHERE kind='notifs' AND id NOT IN (SELECT id FROM item WHERE kind='notifs' ORDER BY at DESC, rowid DESC LIMIT 200)"),
    audit: db.prepare('INSERT INTO audit VALUES(?,?,?,?)'),
  }
  let seq = 0
  const write = (d) => {
    db.exec('BEGIN')
    try {
      for (const [k, v] of Object.entries(d)) {
        if (k === 'pending') continue // siklus yang belum selesai tidak disimpan
        if (k === 'cycles') for (const c of v) q.cycle.run(c.id, c.jobId, c.model, c.operatorId, Math.round(c.end), cycleResult(c.steps), isOpenCycle(c) ? 1 : 0, JSON.stringify(c))
        else if (LISTS.includes(k)) for (const x of v) q.item.run(k, idOf(x), x.at || ++seq, JSON.stringify(x))
        else q.kv.run(k, JSON.stringify(v))
      }
      if (d.notifs) q.prune.run()
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  const parse = (rows) => rows.map((r) => JSON.parse(r.data))
  return {
    db, write,
    load(keep) {
      const kv = Object.fromEntries(db.prepare('SELECT * FROM kv').all().map((r) => [r.key, JSON.parse(r.value)]))
      if (!kv.rules) return null
      const s = { v: 1, ...kv, pending: {} }
      for (const k of LISTS) if (k !== 'cycles') s[k] = parse(db.prepare(`SELECT data FROM item WHERE kind=? ORDER BY ${k === 'notifs' ? 'at DESC' : 'rowid'}`).all(k))
      s.cycles = parse(db.prepare('SELECT data FROM cycle WHERE open=1 OR id IN (SELECT id FROM cycle ORDER BY end_at DESC LIMIT ?) ORDER BY end_at').all(keep))
      return s
    },
    cycles({ job, model, op, from = 0, to = Number.MAX_SAFE_INTEGER, limit = 5000 }) {
      return parse(db.prepare('SELECT data FROM cycle WHERE end_at>=? AND end_at<? AND (?=\'\' OR job_id=?) AND (?=\'\' OR model=?) AND (?=\'\' OR operator_id=?) ORDER BY end_at DESC LIMIT ?').all(from, to, job, job, model, model, op, op, limit))
    },
    cycle: (id) => { const r = db.prepare('SELECT data FROM cycle WHERE id=?').get(id); return r && JSON.parse(r.data) },
    eachCycle: function* () { for (const r of db.prepare('SELECT data FROM cycle').iterate()) yield JSON.parse(r.data) },
    audit: (user, action, detail) => q.audit.run(Date.now(), user, action, detail ? JSON.stringify(detail).slice(0, 2000) : null),
  }
}
