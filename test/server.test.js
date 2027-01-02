import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApp } from '../server/app.js'

const dir = mkdtempSync(path.join(tmpdir(), 'qcai-'))
const PW = 'sandi-uji-123'
let app, U
const start = async (o = {}) => {
  app = await createApp({ dataDir: dir, dist: dir, demo: true, password: PW, aiKey: 'kunci-uji', henkatenKey: 'kunci-henkaten', manifestKey: 'kunci-manifest', ...o })
  await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok))
  U = `http://127.0.0.1:${app.server.address().port}`
}
const call = async (method, p, body, cookie, h = {}) => {
  const r = await fetch(U + '/api/' + p, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...h }, body: body && JSON.stringify(body) })
  return { code: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers.get('set-cookie') }
}
const login = async (username, password = PW) => (await call('POST', 'login', { username, password })).cookie
const act = (cookie, action, args) => call('POST', 'do', { action, args }, cookie)
async function firstEvent(cookie) {
  const c = new AbortController(), r = await fetch(U + '/api/stream', { headers: { cookie }, signal: c.signal })
  let t = ''
  for await (const x of r.body) { t += Buffer.from(x); if (t.includes('\n\n')) break }
  c.abort()
  return JSON.parse(t.split('\n')[1].slice(6))
}
before(() => start())
after(async () => { await app.close(); rmSync(dir, { recursive: true }) })

test('tanpa login semua data ditolak', async () => {
  for (const p of ['me', 'stream', 'cycles', 'compare', 'cycle?id=panoramic-1', 'video/m1']) assert.equal((await call('GET', p)).code, 401, p)
  assert.equal((await act(null, 'decide', {})).code, 401)
})
test('login salah ditolak, cookie aman', async () => {
  assert.equal((await call('POST', 'login', { username: 'sinta', password: 'salah' })).code, 401)
  assert.equal((await call('POST', 'login', { username: 'tidakada', password: PW })).code, 401)
  assert.match((await call('POST', 'login', { username: 'Sinta', password: PW })).raw, /HttpOnly; SameSite=Strict/)
})
test('hak peran dijaga server', async () => {
  const lihat = await login('lina'), admin = await login('mira')
  const a = { cycleId: 'panoramic-122', i: 3, res: 'ok' }
  for (const c of [lihat, admin]) assert.equal((await act(c, 'decide', a)).code, 403)
  assert.equal((await act(lihat, 'demoSwap', { jobId: 'panoramic' })).code, 403)
  assert.equal((await act(await login('sinta'), 'saveUser', { name: 'X', role: 'Admin', areas: null, username: 'xxx', password: PW })).code, 403)
  assert.equal((await act(admin, 'constructor', {})).code, 404)
})
test('alamat kamera dan nama masuk hanya untuk Admin', async () => {
  const gl = await firstEvent(await login('sinta')), ad = await firstEvent(await login('mira'))
  assert.equal(gl.state.cameras[0].url, undefined)
  assert.equal(gl.state.users[0].username, undefined)
  assert.match(ad.state.cameras[0].url, /^rtsp/)
  assert.ok(!JSON.stringify(ad).includes('"hash"'))
})
test('keputusan, tutup NG, dan tersimpan setelah server mulai ulang', async () => {
  const gl = await login('sinta'), at = { cycleId: 'panoramic-139', i: 6 }
  assert.equal((await act(gl, 'closeNg', { ...at, cause: 'a', action: 'b' })).code, 409)
  assert.equal((await act(gl, 'decide', { ...at, res: 'ng' })).code, 200)
  assert.equal((await act(gl, 'decide', { ...at, res: 'ok' })).code, 409)
  assert.equal((await act(gl, 'closeNg', { ...at, cause: ' ', action: 'b' })).code, 400)
  assert.equal((await act(gl, 'closeNg', { ...at, cause: 'Primer kurang', action: 'Diulang' })).code, 200)
  await app.close()
  await start()
  const c = (await call('GET', 'cycle?id=panoramic-139', null, gl)).body
  assert.equal(c.steps[6].closed.cause, 'Primer kurang')
  assert.equal((await call('GET', 'cycles?job=panoramic', null, gl)).body.length >= 140, true)
})
test('rekam, kirim video, anotasi, setujui: tepat satu master aktif', async () => {
  const gl = await login('sinta')
  const id = (await act(gl, 'newMaster', { jobId: 'panoramic', model: 'Yaris Cross', dur: 23 })).body.value
  const v = Buffer.from('isi video')
  const put = (type) => fetch(`${U}/api/video/${id}`, { method: 'PUT', headers: { cookie: gl, 'content-type': type }, body: v })
  assert.equal((await put('text/html')).status, 415)
  assert.equal((await put('video/webm;codecs=vp9')).status, 200)
  assert.equal((await put('video/webm')).status, 409)
  assert.equal(await (await fetch(`${U}/api/video/${id}`, { headers: { cookie: gl } })).text(), 'isi video')
  assert.equal((await act(gl, 'sendMaster', { id })).code, 400)
  for (let k = 0; k < 23; k++) assert.equal((await act(gl, 'saveSeg', { id, k, patch: { s: k, e: k + 1, area: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } } })).code, 200)
  assert.equal((await act(gl, 'sendMaster', { id })).code, 200)
  assert.equal((await act(gl, 'approve', { id })).code, 200)
  const on = app.core.get().masters.filter((m) => m.jobId === 'panoramic' && m.model === 'Yaris Cross' && m.status === 'approved')
  assert.deepEqual(on.map((m) => m.id), [id])
})
test('model YOLO hanya dipasang Admin, dan tersimpan per model', async () => {
  const kirim = (cookie) => fetch(U + '/api/model', { method: 'PUT', headers: { cookie, 'content-type': 'application/octet-stream', 'x-model': encodeURIComponent(JSON.stringify({ name: 'a.onnx', names: ['Kaca'] })) }, body: Buffer.from('isi model') })
  const gl = await login('sinta'), ad = await login('mira')
  assert.equal((await kirim(gl)).status, 403)
  const { id } = await (await kirim(ad)).json()
  assert.deepEqual(app.core.get().detectors.at(-1).names, ['Kaca'])
  assert.equal(await (await fetch(`${U}/api/model/${id}`, { headers: { cookie: gl } })).text(), 'isi model')
  assert.equal((await fetch(`${U}/api/model/${id}`)).status, 401)
  assert.equal((await act(ad, 'removeDetector', { id })).code, 200)
  assert.equal((await fetch(`${U}/api/model/${id}`, { headers: { cookie: gl } })).status, 404)
})
test('area dijaga server: job di luar area tidak terkirim', async () => {
  const ad = await login('mira'), id = (await act(ad, 'saveArea', { name: 'Final', jobIds: [] })).body.value
  assert.equal((await act(ad, 'saveUser', { id: 'u5', name: 'Lina Permata', role: 'Pemantau', areas: [id], username: 'lina' })).code, 200)
  const c = await login('lina'), { state, live } = await firstEvent(c)
  assert.deepEqual([state.jobs.length, state.cycles.length, Object.keys(live).length], [0, 0, 0])
  assert.equal((await call('GET', 'cycles', null, c)).body.length, 0)
  assert.equal((await call('GET', 'cycle?id=panoramic-139', null, c)).code, 404)
  assert.equal((await call('GET', 'compare', null, c)).body.length, 0)
  assert.equal((await call('GET', 'video/m1', null, c)).code, 404)
  await act(ad, 'saveUser', { id: 'u5', name: 'Lina Permata', role: 'Pemantau', areas: null, username: 'lina' })
})
test('manifest dan mapping butuh kunci', async () => {
  const kirim = (key) => call('POST', 'manifest', { units: [{ seq: '9', model: 'Avanza' }] }, null, { authorization: 'Bearer ' + key })
  assert.equal((await kirim('kunci-uji')).code, 401)
  assert.equal((await kirim('kunci-manifest')).code, 200)
  assert.equal((await call('GET', 'ai')).code, 401)
  assert.equal((await call('GET', 'ai', null, null, { authorization: 'Bearer kunci-uji' })).body.cameras[0].model.id, 'bawaan')
})
test('data Henkaten butuh kuncinya sendiri dan langsung dipakai', async () => {
  const kirim = (key, assignments) => call('POST', 'henkaten', { assignments }, null, { authorization: 'Bearer ' + key })
  const row = { jobId: 'panoramic', nik: '100260', name: 'Fajar Nugraha' }
  assert.equal((await kirim('kunci-uji', [row])).code, 401)
  assert.equal((await kirim('kunci-henkaten', [{ jobId: 'tidakada', nik: '1', name: 'A' }])).code, 404)
  assert.deepEqual((await kirim('kunci-henkaten', [row])).body, { ok: true, changed: 1 })
  assert.deepEqual(app.core.get().operators.filter((o) => o.on && o.jobId === 'panoramic').map((o) => o.nik), ['100260'])
})
test('pengguna baru wajib ganti kata sandi, nonaktif langsung keluar', async () => {
  const ad = await login('mira')
  const id = (await act(ad, 'saveUser', { name: 'Baru', role: 'GL', areas: null, username: 'baru', password: 'awal-12345' })).body.value
  assert.ok(id)
  const c = await login('baru', 'awal-12345')
  assert.equal((await act(c, 'readNotifs', {})).code, 403)
  assert.equal((await call('POST', 'password', { old: 'awal-12345', next: 'pendek' }, c)).code, 400)
  assert.equal((await call('POST', 'password', { old: 'awal-12345', next: 'baru-123456' }, c)).code, 200)
  assert.equal((await act(c, 'readNotifs', {})).code, 200)
  await act(ad, 'saveUser', { id, name: 'Baru', role: 'GL', areas: null, username: 'baru', off: true })
  assert.equal((await call('GET', 'me', null, c)).code, 401)
  assert.equal((await act(ad, 'saveUser', { id: 'u3', name: 'Mira', role: 'GL', areas: null, username: 'mira' })).code, 409)
})
test('berkas di luar folder aplikasi tidak bisa dibuka', async () => {
  for (const p of ['/%2e%2e/%2e%2e/etc/passwd', '/demo.db/..%2f..%2fetc/passwd']) assert.equal((await fetch(U + p)).status, 404)
})
test('percobaan login berulang dibatasi', async () => {
  let code
  for (let i = 0; i < 8; i++) code = (await call('POST', 'login', { username: 'arif', password: 'x' })).code
  assert.equal(code, 429)
})

test('kamera perangkat: satu perangkat per kamera, gambar dan foto acuan dijaga hak akses', async () => {
  await app.close()
  const d2 = mkdtempSync(path.join(tmpdir(), 'qcai-nyata-'))
  await start({ dataDir: d2, demo: false, password: 'awal-12345' })
  try {
    let ad = await login('admin', 'awal-12345')
    await call('POST', 'password', { old: 'awal-12345', next: PW }, ad)
    ad = await login('admin')
    await act(ad, 'saveMap', { jobId: 'panoramic', name: 'Kamera uji', aiId: 'bawaan' })
    const cam = (await firstEvent(ad)).state.cameras[0]
    assert.equal(cam.on, false)
    const frames = (station, x = {}) => call('POST', 'frames', { id: cam.id, station, frames: [], ...x }, ad)
    assert.equal((await call('POST', 'frames', { id: cam.id, station: 'perangkat1', frames: [] })).code, 401)
    assert.equal((await frames('perangkat1')).code, 200)
    assert.equal((await frames('perangkat2')).code, 409)
    const put = (p, type = 'image/jpeg', h = {}) => fetch(`${U}/api/${p}`, { method: 'PUT', headers: { cookie: ad, 'content-type': type, ...h }, body: 'jpg' })
    assert.equal((await put(`picture/${cam.id}?station=perangkat2`)).status, 409)
    assert.equal((await put(`picture/${cam.id}?station=perangkat1`, 'image/jpeg', { 'x-pose': '{"l":[0.1,0.2]}' })).status, 200)
    const r = await fetch(`${U}/api/picture/${cam.id}`, { headers: { cookie: ad } })
    assert.equal(r.headers.get('x-pose'), '{"l":[0.1,0.2]}')
    assert.equal(await r.text(), 'jpg')
    assert.equal((await fetch(`${U}/api/picture/${cam.id}`)).status, 401)
    assert.equal((await put(`ref/${cam.id}`, 'text/html')).status, 415)
    assert.equal((await put(`ref/${cam.id}`)).status, 200)
    assert.equal((await put('clip/tidakada/0', 'application/octet-stream')).status, 404)
    assert.equal((await frames('perangkat1', { off: true })).code, 200)
    assert.equal((await frames('perangkat2')).code, 200)
  } finally { await app.close(); rmSync(d2, { recursive: true }); await start() }
})
