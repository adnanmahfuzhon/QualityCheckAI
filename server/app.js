// Server QualityCheckAI: API, siaran data live, dan berkas aplikasi. Tanpa paket tambahan.
import http from 'node:http'
import secure from 'node:https'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, renameSync, statSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { createCore, compare, fail, isOpenCycle, findCycle } from '../src/core.js'
import { seed, emptySeed } from '../src/data.js'
import { migrate } from '../src/migrate.js'
import { can, jobsOf, scope } from '../src/logic.js'
import { openDb, diff, EMPTY } from './db.js'
import { createAuth, sameKey, checkPassword } from './auth.js'

const KEEP = 1500, SEND = 500, CLIP_DAYS = 30, LOST = 8000, MAX_VIDEO = 500 * 1024 * 1024
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.task': 'application/octet-stream' }

export async function createApp({ dataDir, dist, demo = false, password, aiKey = '', henkatenKey = '', manifestKey = '', https = false, tls = null }) {
  const videos = path.join(dataDir, 'video'), clips = path.join(dataDir, 'klip'), refs = path.join(dataDir, 'acuan')
  for (const d of [videos, clips, refs]) mkdirSync(d, { recursive: true })
  const store = openDb(path.join(dataDir, demo ? 'demo.db' : 'qualitycheckai.db'))
  const auth = createAuth(store.db)
  let first = null
  let state = store.load(KEEP)
  if (state) { const m = migrate(state, demo); store.write(diff(state, m)); state = m } else {
    if (demo) { const { userId, ...s } = seed(); state = migrate({ ...s, pending: {} }, true) } else {
      state = migrate({ ...emptySeed(), pending: {}, users: [{ id: 'u1', username: 'admin', name: 'Admin', role: 'Admin', areas: null, last: null }] })
    }
    store.write(diff(EMPTY, state))
  }
  const without = state.users.filter((u) => !auth.has(u.id))
  if (without.length) {
    first = password || randomBytes(9).toString('base64url')
    for (const u of without) await auth.setPassword(u.id, first, !demo)
  }

  /* ---------- Siaran ke layar ---------- */
  const clients = new Set()
  const view = (user, d, full = d) => {
    if (user.role === 'Admin') return d
    const o = { ...scope(user, d, full) }
    if (o.cameras) o.cameras = o.cameras.map(({ url, ...c }) => c) // alamat kamera bisa memuat kata sandi
    if (o.users) o.users = o.users.map(({ username, ...u }) => u)
    return o
  }
  const send = (c, event, data) => c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  const slim = (L) => { if (!L) return null; const { obs, seen, ...x } = L; return x }
  function full(c, u, s) {
    const cycles = s.cycles.filter((x, i) => i >= s.cycles.length - SEND || isOpenCycle(x))
    send(c, 'full', { now: Date.now(), userId: u.id, demo, state: view(u, { ...s, cycles }), live: Object.fromEntries(Object.entries(core.live).filter(([k]) => core.sees(u, k)).map(([k, L]) => [k, slim(L)])) })
  }
  const core = createCore(state, {
    simulate: demo, keep: KEEP,
    onChange(prev, next) {
      const d = diff(prev, next)
      store.write(d)
      for (const c of clients) { const u = next.users.find((x) => x.id === c.userId); if (!u) continue
        // batas area berubah: kirim ulang semuanya supaya yang di luar area hilang dari layar
        if (d.areas || (d.users || []).some((x) => x.id === u.id && String(x.areas) !== String(prev.users.find((y) => y.id === u.id)?.areas))) full(c, u, next)
        else send(c, 'patch', view(u, d, next)) }
    },
    onLive(jobId, L) { for (const c of clients) { const u = core.get().users.find((x) => x.id === c.userId); if (u && core.sees(u, jobId)) send(c, 'live', { jobId, L: slim(L) }) } },
  })
  const closeStreams = (userId) => { for (const c of clients) if (c.userId === userId) c.res.end() }

  /* ---------- Bantuan HTTP ---------- */
  const token = (req) => /(?:^|;\s*)qcai=([\w-]+)/.exec(req.headers.cookie || '')?.[1]
  const json = (res, code, data, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(data)) }
  async function body(req) {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) fail('Isi harus JSON.', 415)
    const parts = []
    let n = 0
    for await (const c of req) { n += c.length; if (n > 1e6) fail('Isi terlalu besar.', 413); parts.push(c) }
    let v
    try { v = JSON.parse(Buffer.concat(parts).toString() || '{}') } catch { fail('Isi bukan JSON yang benar.') }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : fail('Isi bukan JSON yang benar.')
  }
  const cookie = (t, age) => ({ 'set-cookie': `qcai=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${https ? '; Secure' : ''}` })
  function who(req, allowMustChange) {
    const id = auth.userId(token(req)), u = id && core.get().users.find((x) => x.id === id && !x.off)
    if (!u) fail('Silakan masuk dulu.', 401)
    if (!allowMustChange && auth.mustChange(u.id)) fail('Ganti kata sandi dulu.', 403)
    return u
  }
  const machine = (req, key, name) => { if (!key || !sameKey(/^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1], key)) fail(`Kunci ${name} salah.`, 401) }
  const need = (u, right) => can(u, right) || fail('Peran kamu tidak boleh melakukan ini.', 403)
  const videoFile = (id) => { const m = core.get().masters.find((x) => x.id === id); if (!m) fail('Rekaman tidak ditemukan.', 404); return [m, path.join(videos, `${m.id}.bin`)] }

  const modelFile = (id) => path.join(dataDir, id === 'lama' ? 'model.onnx' : `model-${String(id).replace(/\W/g, '')}.onnx`)

  const API = {
    'POST login': async (req, res) => {
      const b = await body(req), r = await auth.login(core.get().users, b.username, b.password, req.socket.remoteAddress)
      core.touchUser(r.user.id)
      store.audit(r.user.id, 'login')
      json(res, 200, { ok: true }, cookie(r.token, r.maxAge))
    },
    'POST logout': async (req, res) => { await body(req); auth.logout(token(req)); json(res, 200, { ok: true }, cookie('', 0)) },
    'GET me': (req, res) => { const u = who(req, true); json(res, 200, { id: u.id, name: u.name, role: u.role, mustChange: auth.mustChange(u.id), demo }) },
    'POST password': async (req, res) => {
      const u = who(req, true), b = await body(req)
      await auth.change(u.id, b.old, b.next)
      auth.kick(u.id, token(req))
      store.audit(u.id, 'password')
      json(res, 200, { ok: true })
    },
    'POST do': async (req, res) => {
      const u = who(req), { action, args = {} } = await body(req)
      if (!args || typeof args !== 'object') fail('Isi tindakan salah.')
      const { password: pw, ...rest } = args
      if (action === 'saveUser') {
        need(u, 'atur')
        if (typeof rest.username !== 'string') fail('Nama masuk wajib diisi.')
        if (!rest.id || pw) checkPassword(pw)
      }
      const value = core.act(u, action, rest)
      if (action === 'saveUser') {
        if (pw) { await auth.setPassword(value, pw, true); auth.kick(value) }
        if (rest.off) auth.kick(value)
        closeStreams(value)
      }
      if (action === 'removeClip') rmSync(path.join(videos, `${rest.id}.bin`), { force: true })
      if (action === 'removeDetector') rmSync(modelFile(rest.id), { force: true })
      if (action !== 'saveSeg' && action !== 'readNotifs') store.audit(u.id, action, rest)
      json(res, 200, { value: value ?? null })
    },
    // Titik tangan dari perangkat kamera (laptop atau tablet yang membuka aplikasi). Satu kamera hanya boleh dari satu perangkat.
    'POST frames': async (req, res) => {
      const u = who(req), b = await body(req), c = camera(u, b.id, 'anotasi'), st = typeof b.station === 'string' && /^\w{4,20}$/.test(b.station) ? b.station : fail('Perangkat tidak dikenal.')
      if (demo) fail('Mode contoh tidak memakai kamera asli.', 403)
      const old = stations.get(c.id)
      if (b.off) { if (old?.st === st) { stations.delete(c.id); core.setOn(c.id, false) } return json(res, 200, { ok: true }) }
      if (old && old.st !== st && Date.now() - old.at < LOST) fail(`${c.name} sedang dipakai perangkat lain. Matikan dulu di sana.`, 409)
      stations.set(c.id, { ...(old?.st === st && old), st, at: Date.now() })
      if (typeof b.moved === 'boolean') { core.setShift(c.id, b.moved); return json(res, 200, { ok: true }) }
      if (!Array.isArray(b.frames) || b.frames.length > 300) fail('Isi kiriman salah.')
      core.setOn(c.id, true)
      const jobId = core.get().cameras.find((x) => x.id === c.id).jobId, out = { bad: [] }
      if (!jobId) out.idle = 'Kamera belum dipasangkan ke job'
      else for (const f of b.frames) { const r = core.ingest({ type: 'frame', jobId, at: f?.at, left: f?.left, right: f?.right, objects: f?.objects }); out.idle = r.idle; if (r.bad) out.bad.push(...r.bad) }
      json(res, 200, out)
    },
    'POST ai': async (req, res) => {
      machine(req, aiKey, 'AI')
      json(res, 200, core.ingest(await body(req)))
    },
    // mapping kamera x job x model AI, dibaca program AI saat mulai
    'GET ai': (req, res) => {
      machine(req, aiKey, 'AI')
      const s = core.get()
      json(res, 200, { cameras: s.cameras.filter((c) => c.jobId).map(({ id, name, url, jobId, aiId, on }) => ({ id, name, url, jobId, on, model: s.detectors.find((d) => d.id === aiId) || { id: 'bawaan', name: 'YOLOX-Tiny bawaan' } })), rules: s.rules })
    },
    'POST manifest': async (req, res) => {
      machine(req, manifestKey, 'manifest')
      json(res, 200, core.receive((await body(req)).units))
    },
    'POST henkaten': async (req, res) => {
      machine(req, henkatenKey, 'Henkaten')
      json(res, 200, core.assign((await body(req)).assignments))
    },
    'GET cycles': (req, res, url) => {
      const u = who(req), ok = jobsOf(u, core.get().areas)
      need(u, 'lihat')
      const g = (k) => url.searchParams.get(k) || '', n = (k) => (/^\d+$/.test(g(k)) ? +g(k) : undefined)
      json(res, 200, store.cycles({ job: g('job'), model: g('model'), op: g('op'), from: n('from'), to: n('to') }).filter((c) => !ok || ok.has(c.jobId)))
    },
    'GET cycle': (req, res, url) => {
      const u = who(req), c = store.cycle(url.searchParams.get('id') || '')
      need(u, 'lihat')
      if (!c || !core.sees(u, c.jobId)) fail('Siklus tidak ditemukan.', 404)
      json(res, 200, c)
    },
    'GET compare': (req, res) => { const u = who(req); need(u, 'lihat'); json(res, 200, compare(core.get().masters, store.eachCycle()).filter((x) => core.sees(u, x.jobId))) },
    'GET stream': (req, res) => {
      const u = who(req), s = core.get()
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
      const c = { res, userId: u.id, req }
      full(c, u, s)
      clients.add(c)
      res.on('close', () => clients.delete(c))
    },
    'POST reset': async (req, res) => {
      const u = who(req)
      need(u, 'atur')
      await body(req)
      if (!demo) fail('Hanya tersedia di mode contoh.', 403)
      const { userId, ...s } = seed()
      // akun dan kata sandi tetap, hanya data kerja yang kembali ke contoh
      const next = migrate({ ...s, users: core.get().users, pending: {} }, true)
      store.db.exec("DELETE FROM cycle; DELETE FROM item WHERE kind<>'users'; DELETE FROM kv")
      store.write(diff({ ...EMPTY, users: next.users }, next))
      core.reset(next)
      for (const c of clients) c.res.end()
      store.audit(u.id, 'reset')
      json(res, 200, { ok: true })
    },
  }
  const stations = new Map() // kamera -> perangkat yang mengirim, dengan gambar terakhirnya
  function camera(u, id, right) {
    const c = core.get().cameras.find((x) => x.id === id)
    need(u, right)
    if (!c || (c.jobId && !core.sees(u, c.jobId))) fail('Kamera tidak ditemukan.', 404)
    return c
  }
  const bytes = async (req, type, max) => {
    if (req.headers['content-type'] !== type) fail('Jenis berkas tidak didukung.', 415)
    const parts = []
    let n = 0
    for await (const c of req) { n += c.length; if (n > max) fail('Berkas terlalu besar.', 413); parts.push(c) }
    return Buffer.concat(parts)
  }
  const give = (res, file, type) => { if (!existsSync(file)) { res.writeHead(204); return res.end() } res.writeHead(200, { 'content-type': type, 'content-length': statSync(file).size, 'cache-control': 'private, no-store' }); return pipeline(createReadStream(file), res) }
  /** Gambar terbaru dari perangkat kamera, hanya di memori. */
  async function picture(req, res, id, url) {
    const u = who(req), c = camera(u, id, req.method === 'PUT' ? 'anotasi' : 'lihat'), s = stations.get(c.id)
    if (req.method === 'PUT') {
      const jpg = await bytes(req, 'image/jpeg', 1e6), pose = String(req.headers['x-pose'] || 'null')
      if (!s || s.st !== url.searchParams.get('station')) fail('Kamera ini dikirim perangkat lain.', 409)
      if (pose.length > 1000 || !/^[\w\s{}\[\]":,.\-]*$/.test(pose)) fail('Titik tubuh salah.')
      Object.assign(s, { jpg, pose, shot: Date.now() })
      return json(res, 200, { ok: true })
    }
    if (req.method !== 'GET') fail('Tidak ditemukan.', 404)
    if (!s?.jpg || Date.now() - s.shot > LOST) { res.writeHead(204); return res.end() }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': s.jpg.length, 'cache-control': 'no-store', 'x-pose': s.pose })
    res.end(s.jpg)
  }
  async function reference(req, res, id) {
    const u = who(req), c = camera(u, id, req.method === 'PUT' ? 'atur' : 'lihat'), file = path.join(refs, `${c.id}.jpg`)
    if (req.method === 'GET') return give(res, file, 'image/jpeg')
    if (req.method !== 'PUT' || req.headers['content-type'] !== 'image/jpeg') fail('Jenis berkas tidak didukung.', 415)
    await saveFile(req, file, 5e6, 'Foto terlalu besar.')
    json(res, 200, { ok: true })
  }
  async function clip(req, res, id, i) {
    const u = who(req), c = findCycle(core.get(), id) || store.cycle(id), L = Object.values(core.live).find((x) => x.id === id), jobId = c?.jobId || L?.jobId, file = path.join(clips, `${id}-${i}.bin`)
    need(u, req.method === 'PUT' ? 'anotasi' : 'lihat')
    if (!jobId || !core.sees(u, jobId)) fail('Siklus tidak ditemukan.', 404)
    if (req.method === 'GET') return give(res, file, 'application/octet-stream')
    if (req.method !== 'PUT' || req.headers['content-type'] !== 'application/octet-stream') fail('Jenis berkas tidak didukung.', 415)
    if (!(c || L).steps[i] || (c || L).steps[i].res === 'ok' || existsSync(file)) fail('Klip ini tidak diperlukan.', 409)
    await saveFile(req, file, 20e6, 'Klip terlalu besar.')
    json(res, 200, { ok: true })
  }
  /** Klip lama dihapus supaya penyimpanan tidak penuh. */
  const sweep = () => { for (const f of readdirSync(clips)) { const p = path.join(clips, f); if (Date.now() - statSync(p).mtimeMs > CLIP_DAYS * 86400000) rmSync(p, { force: true }) } }
  const watch = () => { for (const [id, s] of stations) if (Date.now() - s.at > LOST) { stations.delete(id); core.setOn(id, false) } }
  async function saveFile(req, file, max, msg) {
    let n = 0
    const tmp = `${file}.${randomBytes(4).toString('hex')}`
    const cap = new Transform({ transform(c, _, cb) { n += c.length; cb(n > max ? Object.assign(new Error(msg), { code: 413 }) : null, c) } })
    try { await pipeline(req, cap, createWriteStream(tmp)); renameSync(tmp, file) } catch (e) { rmSync(tmp, { force: true }); throw e }
    return n
  }
  /** Model YOLOX hasil latihan. Nama kelas dikirim di header supaya berkasnya bisa langsung ditulis. */
  async function model(req, res, id) {
    const u = who(req)
    if (req.method === 'GET') {
      need(u, 'lihat')
      const file = modelFile(id)
      if (!core.get().detectors.some((d) => d.id === id) || !existsSync(file)) fail('Model hasil latihan belum ada.', 404)
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'private, no-store' })
      return pipeline(createReadStream(file), res)
    }
    need(u, 'atur')
    if (req.method !== 'PUT' || id || req.headers['content-type'] !== 'application/octet-stream') fail('Jenis berkas tidak didukung.', 415)
    let d
    try { d = JSON.parse(decodeURIComponent(req.headers['x-model'] || '')) } catch { fail('Keterangan model salah.') }
    const good = (x, n) => typeof x === 'string' && x.trim() && x.length <= n
    if (!good(d?.name, 120) || !Array.isArray(d.names) || !d.names.length || d.names.length > 80 || !d.names.every((x) => good(x, 40))) fail('Keterangan model salah.')
    const tmp = path.join(dataDir, `baru-${randomBytes(4).toString('hex')}.onnx`)
    await saveFile(req, tmp, 300 * 1024 * 1024, 'Model terlalu besar.')
    const nid = core.addDetector({ name: d.name, names: d.names, by: u.name })
    renameSync(tmp, modelFile(nid))
    store.audit(u.id, 'model-pasang', { name: d.name })
    json(res, 200, { id: nid })
  }
  async function video(req, res, id) {
    const u = who(req)
    const [m, file] = videoFile(id)
    if (!core.sees(u, m.jobId)) fail('Rekaman tidak ditemukan.', 404)
    if (req.method === 'GET') {
      need(u, 'lihat')
      if (!m.video || !existsSync(file)) fail('Rekaman tidak ditemukan.', 404)
      res.writeHead(200, { 'content-type': m.video, 'content-length': statSync(file).size, 'cache-control': 'private, no-store' })
      return pipeline(createReadStream(file), res)
    }
    if (req.method !== 'PUT') fail('Tidak ditemukan.', 404)
    need(u, 'anotasi')
    if (!['draft', 'latih'].includes(m.status) || m.video) fail('Rekaman ini sudah tersimpan.', 409)
    const type = (req.headers['content-type'] || '').split(';')[0]
    if (!['video/webm', 'video/mp4'].includes(type)) fail('Jenis video tidak didukung.', 415)
    await saveFile(req, file, MAX_VIDEO, 'Video terlalu besar.')
    core.upMaster(id, { video: type })
    json(res, 200, { ok: true })
  }
  function files(req, res, p) {
    if (req.method !== 'GET' && req.method !== 'HEAD') fail('Tidak ditemukan.', 404)
    const root = path.resolve(dist), f = path.resolve(root, '.' + (p === '/' ? '/index.html' : p))
    if (!f.startsWith(root + path.sep) || !existsSync(f) || !statSync(f).isFile()) fail(existsSync(root) ? 'Tidak ditemukan.' : 'Jalankan "npm run build" dulu.', 404)
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    if (req.method === 'HEAD') return res.end()
    return pipeline(createReadStream(f), res)
  }

  if (!demo) for (const c of core.get().cameras) core.setOn(c.id, false) // perangkat kamera harus menyambung lagi
  sweep()
  const handler = async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    res.setHeader('permissions-policy', 'camera=(self), microphone=(), geolocation=()')
    try {
      const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname)
      if (!p.startsWith('/api/')) return await files(req, res, p)
      const mo = /^\/api\/model(?:\/(\w+))?$/.exec(p)
      if (mo) return await model(req, res, mo[1])
      const pi = /^\/api\/(picture|ref)\/(\w+)$/.exec(p)
      if (pi) return await (pi[1] === 'ref' ? reference(req, res, pi[2]) : picture(req, res, pi[2], url))
      const kl = /^\/api\/clip\/([\w-]+)\/(\d{1,3})$/.exec(p)
      if (kl) return await clip(req, res, kl[1], +kl[2])
      const v = /^\/api\/video\/(\w+)$/.exec(p)
      if (v) return await video(req, res, v[1])
      const k = `${req.method} ${p.slice(5)}`
      if (!Object.hasOwn(API, k)) fail('Tidak ditemukan.', 404)
      await API[k](req, res, url)
    } catch (e) {
      const code = Number.isInteger(e.code) ? e.code : e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500
      if (code === 500 && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(e)
      if (res.headersSent) res.destroy()
      else json(res, code, { error: code === 500 ? 'Server bermasalah. Coba lagi.' : e.message }, code === 413 ? { connection: 'close' } : {})
    }
  }
  const server = tls ? secure.createServer(tls, handler) : http.createServer(handler)
  const guard = (f) => () => { try { f() } catch (e) { console.error(e) } }
  const timers = [setInterval(guard(() => core.advance()), demo ? 100 : 5000), setInterval(guard(() => core.checkReminders()), 5000), setInterval(guard(watch), 2000), setInterval(guard(sweep), 3600000),
    // detak supaya sambungan tetap hidup, sekaligus menutup sesi yang sudah habis
    setInterval(guard(() => { for (const c of clients) { try { who(c.req); c.res.write(': detak\n\n') } catch { c.res.end() } } }), 20000)]
  return {
    server, core, first,
    close() { timers.forEach(clearInterval); for (const c of clients) c.res.end(); server.closeAllConnections(); return new Promise((ok) => server.close(() => { store.db.close(); ok() })) },
  }
}
