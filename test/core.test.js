import test from 'node:test'
import assert from 'node:assert/strict'
import { createCore } from '../src/core.js'
import { seed } from '../src/data.js'
import { stepsOf, scope } from '../src/logic.js'

const ok = { left: 5, right: 5 }
const make = () => { const core = createCore(seed()); const send = (type, x = {}) => core.ingest({ type, jobId: 'panoramic', ...x }); return { core, send } }

test('hasil AI: siklus lengkap masuk riwayat, langkah kurang jadi NG', () => {
  const { core, send } = make(), before = core.get().cycles.length
  send('start')
  for (let step = 1; step <= 23; step++) { send('step', { step, conf: 90 }); send('step-end', { step, dur: 5, obs: step === 3 ? { left: 0.1, right: 0.1 } : ok }) }
  assert.deepEqual(send('step-end', { step: 23, dur: 5, obs: ok, type: 'end' }).results, Array.from({ length: 23 }, (_, i) => (i === 2 ? 'ng' : 'ok')))
  assert.equal(core.get().cycles.length, before + 1)
  assert.deepEqual(core.get().pending, {})
})
test('langkah yang dilewati jadi NG, urutan mundur ditolak', () => {
  const { core, send } = make()
  send('start')
  send('step', { step: 3 })
  assert.deepEqual(core.live.panoramic.steps.map((x) => x.res), ['ng', 'ng'])
  assert.throws(() => send('step', { step: 1 }), /sudah dinilai/)
})
test('tangan tidak terlihat jadi Perlu dicek dan GL bisa memutuskan saat siklus berjalan', () => {
  const { core, send } = make(), gl = core.get().users.find((u) => u.role === 'GL')
  const { cycleId } = send('start')
  assert.equal(send('step-end', { step: 1, dur: 5, obs: { left: 0, right: 0, hiddenLeft: 2 } }).results[0], 'cek')
  core.act(gl, 'decide', { cycleId, i: 0, res: 'ok' })
  send('end')
  assert.equal(core.get().cycles.at(-1).steps[0].decision.res, 'ok')
})
test('model tanpa master tidak dinilai, kamera mati memutus siklus', () => {
  const { core, send } = make()
  core.reset({ ...core.get(), masters: core.get().masters.filter((m) => m.model !== 'Avanza') })
  assert.throws(() => send('start', { model: 'Avanza' }), /belum siap/)
  send('start')
  assert.equal(core.live.panoramic.unit.id, 'u143')
  send('camera', { on: false })
  assert.equal(core.live.panoramic, undefined)
  assert.throws(() => send('step', { step: 1 }), /Tidak ada siklus/)
})
test('tanpa simulasi tidak ada siklus karangan', () => {
  const { core } = make()
  core.advance(); core.advance(Date.now() + 60000)
  assert.deepEqual(core.live, {})
})
const onJob = (core, id) => core.get().operators.find((o) => o.on && o.jobId === id)?.name
test('pergantian operator dari Henkaten berlaku mulai siklus berikutnya', () => {
  const { core, send } = make()
  send('start')
  core.assign([{ jobId: 'panoramic', nik: '900001', name: 'Operator Baru' }])
  send('end')
  send('start'); send('end')
  const [a, b] = core.get().cycles.slice(-2).map((c) => core.get().operators.find((o) => o.id === c.operatorId).name)
  assert.deepEqual([a, b], ['Raka Wijaya', 'Operator Baru'])
  assert.deepEqual((({ from, to }) => [from, to])(core.get().henkaten.changes[0]), ['Raka Wijaya', 'Operator Baru'])
})
test('tukar tempat, job kosong, dan kiriman berulang', () => {
  const { core } = make(), s0 = core.get()
  core.reset({ ...s0, jobs: [...s0.jobs, { ...s0.jobs[0], id: 'depan', name: 'Job kedua' }] })
  core.assign([{ jobId: 'depan', nik: '100241', name: 'Dimas Prakoso' }])
  const swap = [{ jobId: 'panoramic', nik: '100241', name: 'Dimas Prakoso' }, { jobId: 'depan', nik: '100234', name: 'Raka Wijaya' }]
  assert.equal(core.assign(swap).changed, 2)
  assert.equal(core.assign(swap).changed, 0)
  assert.deepEqual([onJob(core, 'panoramic'), onJob(core, 'depan')], ['Dimas Prakoso', 'Raka Wijaya'])
  core.assign([{ jobId: 'panoramic', nik: null }])
  assert.equal(onJob(core, 'panoramic'), undefined)
  assert.throws(() => core.assign([{ ...swap[0], jobId: 'depan' }, { ...swap[0], jobId: 'panoramic' }]), /dua job/)
  assert.equal(onJob(core, 'depan'), 'Raka Wijaya')
})
test('data versi lama tetap terbuka', () => {
  const { henkaten, ...old } = seed()
  old.users = [...old.users, { id: 'u6', name: 'Tablet', role: 'Stasiun', area: 'x' }]
  const s = createCore(old).get()
  assert.deepEqual(s.henkaten, { at: null, changes: [] })
  assert.equal(s.users.at(-1).role, 'Pemantau')
  assert.deepEqual(s.users.at(-1).areas, [])
  assert.deepEqual(s.users[1].areas, null)
})

const gl = (core) => core.get().users.find((u) => u.role === 'GL')
const work = [{ name: 'Ambil kaca', target: 2.5, hand: 'any' }, { name: 'Cek primer', target: 0.5, hand: 'any', variant: 'W/Panoramic' }]
test('urutan kerja diganti per model, master lama jadi riwayat', () => {
  const { core, send } = make(), user = gl(core), arg = { jobId: 'panoramic', model: 'Avanza', steps: work }
  assert.throws(() => core.act(user, 'saveSteps', arg), /dikunci/)
  core.act(user, 'importSteps', { ...arg, name: 'Kaca atap', use: true })
  const s = core.get(), job = s.jobs[0]
  assert.deepEqual([job.name, stepsOf(job, 'Avanza').length, stepsOf(job, 'Yaris Cross').length], ['Kaca atap', 2, 23])
  assert.equal(s.masters.find((m) => m.id === 'm2').steps.length, 29)
  assert.throws(() => send('start', { model: 'Avanza' }), /belum siap/)
  assert.equal(send('start', { model: 'Yaris Cross' }).steps.length, 23)
  const id = core.act(user, 'newMaster', { jobId: 'panoramic', model: 'Avanza', dur: 3 })
  assert.deepEqual(core.get().masters.find((m) => m.id === id).segs.map((g) => g.minSec), [0.5, 0.25])
})
test('mode contoh langsung menjalankan urutan kerja yang baru', () => {
  const core = createCore(seed(), { simulate: true }), user = gl(core)
  core.act(user, 'selectModel', { jobId: 'panoramic', model: 'Avanza' })
  core.act(user, 'importSteps', { jobId: 'panoramic', model: 'Avanza', steps: work, use: true })
  core.advance()
  assert.deepEqual(core.live.panoramic.names, ['Ambil kaca', 'Cek primer'])
})
test('kotak objek: tersimpan per gambar, label yang dipakai tidak bisa dihapus', () => {
  const { core } = make(), user = gl(core), box = { label: 'l4', x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
  core.act(user, 'saveBoxes', { id: 'm1', t: 1.04, boxes: [box, { ...box, label: 'l1', draft: true, score: 0.7 }] })
  core.act(user, 'saveBoxes', { id: 'm1', t: 1, boxes: [box] })
  assert.deepEqual(core.get().marks.filter((m) => m.t === 1).map((m) => m.boxes), [[box]])
  assert.throws(() => core.act(user, 'saveBoxes', { id: 'm1', t: 1, boxes: [{ ...box, x: 0.95 }] }), /Ukuran/)
  assert.throws(() => core.act(user, 'saveBoxes', { id: 'm1', t: 1, boxes: [{ ...box, label: 'zz' }] }), /tidak dikenal/)
  assert.throws(() => core.act(user, 'removeLabel', { id: 'l4' }), /masih dipakai/)
  assert.throws(() => core.act(user, 'addLabel', { name: 'jig' }), /sudah ada/)
  core.act(user, 'removeLabel', { id: core.act(user, 'addLabel', { name: 'Sealer' }) })
})
test('data versi lama dengan satu urutan kerja untuk semua model tetap terbuka', () => {
  const old = seed()
  old.jobs = [{ ...old.jobs[0], steps: work }]
  assert.equal(stepsOf(createCore(old).get().jobs[0], 'Avanza').length, 2)
})

test('versi lama urutan kerja bisa dipakai lagi beserta masternya', () => {
  const { core } = make(), user = gl(core), v1 = core.get().jobs[0].ver.Avanza
  const v2 = core.act(user, 'importSteps', { jobId: 'panoramic', model: 'Avanza', steps: work, file: 'baru.csv' })
  assert.equal(core.get().jobs[0].ver.Avanza, v1)
  core.act(user, 'useVersion', { id: v2 })
  assert.equal(core.get().masters.some((m) => m.model === 'Avanza' && m.status === 'approved'), false)
  core.act(user, 'useVersion', { id: v1 })
  assert.deepEqual(core.get().masters.filter((m) => m.model === 'Avanza').map((m) => m.status), ['approved', 'review'])
  assert.equal(stepsOf(core.get().jobs[0], 'Avanza').length, 29)
  assert.equal(core.get().versions.find((v) => v.id === v2).to > 0, true)
  assert.throws(() => core.act(user, 'useVersion', { id: v1 }), /sudah dipakai/)
})
test('takt time per plant dicatat di siklus dan tidak mengubah riwayat', () => {
  const { core, send } = make(), user = gl(core)
  send('start'); send('end')
  core.act(user, 'setTakt', { plantId: 'p2', takt: 120 })
  send('start'); send('end')
  assert.deepEqual(core.get().cycles.slice(-2).map((c) => c.takt), [144, 120])
  assert.throws(() => core.act(core.get().users.find((u) => u.role === 'Pemantau'), 'setTakt', { plantId: 'p2', takt: 1 }), /Peran/)
})
test('model kendaraan mengikuti urutan manifest, dan bisa dibetulkan', () => {
  const { core, send } = make(), user = gl(core)
  core.receive([{ seq: '9001', model: 'Avanza', vin: 'X1' }, { seq: '9002', model: 'Yaris Cross', vin: 'X2' }])
  assert.equal(send('start').model, 'Yaris Cross'); send('end')
  assert.equal(send('start').model, 'Avanza'); send('end')
  assert.deepEqual(core.get().cycles.slice(-2).map((c) => c.unit.id), ['u143', 'u144'])
  assert.equal(send('start', { unitId: 'X1' }).model, 'Avanza'); send('end')
  core.act(user, 'skipUnit', { jobId: 'panoramic', unitId: 'X2' })
  assert.throws(() => send('start'), /manifest/)
  core.act(user, 'selectModel', { jobId: 'panoramic', model: 'Avanza' })
  send('start')
  assert.equal(core.live.panoramic.unit, null)
})
test('mapping: satu job satu kamera, pindah job harus simpan posisi lagi', () => {
  const { core } = make(), ad = core.get().users.find((u) => u.role === 'Admin'), c = core.get().cameras[0]
  const m = { name: 'Kamera 2', url: 'rtsp://x', jobId: 'panoramic', aiId: 'bawaan' }
  assert.throws(() => core.act(ad, 'saveMap', m), /sudah memakai/)
  assert.throws(() => core.act(ad, 'saveMap', { ...m, aiId: 'zz' }), /tidak dikenal/)
  const id = core.act(ad, 'saveMap', { ...m, jobId: '' })
  core.act(ad, 'saveMap', { id: c.id, name: c.name, url: c.url, jobId: null, aiId: 'bawaan' })
  core.act(ad, 'saveMap', { ...m, id })
  assert.equal(core.get().cameras[0].ref, null)
  assert.equal(core.get().cameras[1].jobId, 'panoramic')
  const ai = core.addDetector({ name: 'a.onnx', names: ['Kaca'], by: 'x' })
  core.act(ad, 'saveMap', { ...m, id, aiId: ai })
  assert.throws(() => core.act(ad, 'removeDetector', { id: ai }), /masih dipakai/)
})
test('area membatasi job yang bisa dilihat dan diubah', () => {
  const { core } = make(), ad = core.get().users.find((u) => u.role === 'Admin')
  const id = core.act(ad, 'saveArea', { name: 'Final', jobIds: [] }), u = core.get().users.find((x) => x.role === 'GL')
  core.act(ad, 'saveUser', { id: u.id, name: u.name, role: 'GL', areas: [id] })
  const me = core.get().users.find((x) => x.id === u.id), v = scope(me, core.get())
  assert.deepEqual([v.jobs, v.cycles, v.masters, v.marks, v.cameras, v.notifs, v.versions].map((x) => x.length), [0, 0, 0, 0, 0, 0, 0])
  assert.equal(scope(ad, core.get()).jobs.length, 1)
  for (const [a, x] of [['newClip', { jobId: 'panoramic', model: 'Avanza', dur: 5, name: 'x' }], ['saveSeg', { id: 'm7', k: 0, patch: {} }], ['decide', { cycleId: 'panoramic-139', i: 6, res: 'ok' }]]) assert.throws(() => core.act(me, a, x), /luar area/)
  assert.throws(() => core.act(ad, 'removeArea', { id }), /masih dipakai/)
})
test('titik tangan dari program AI menjalankan siklus', () => {
  const { core, send } = make(), user = gl(core)
  core.act(user, 'importSteps', { jobId: 'panoramic', model: 'Yaris Cross', steps: work, use: true })
  const id = core.act(user, 'newMaster', { jobId: 'panoramic', model: 'Yaris Cross', dur: 3 })
  ;[0.1, 0.6].forEach((x, k) => core.act(user, 'saveSeg', { id, k, patch: { s: k, e: k + 1, area: { x, y: 0.1, w: 0.2, h: 0.2 } } }))
  core.act(user, 'sendMaster', { id }); core.act(user, 'approve', { id })
  const t0 = Date.now() - 20000, at = (x) => ({ x, y: 0.2 }), out = []
  for (let k = 0; k <= 60; k++) out.push(...send('frame', { at: t0 + k * 100, left: at(k < 5 ? 0.45 : k < 25 ? 0.2 : 0.7), right: at(0.45) }).events || [])
  // tangan masih di area 2, jadi langkah terakhir belum selesai
  assert.deepEqual(out, ['start', 'step', 'step-end', 'step'])
  for (let k = 61; k <= 75; k++) send('frame', { at: t0 + k * 100, left: at(0.45), right: at(0.45) })
  assert.deepEqual(core.get().cycles.at(-1).steps.map((x) => x.res), ['ok', 'ok'])
})

/** Data tanpa simulasi: 3 langkah, kamera menyala, master disetujui. */
function trial() {
  const s = seed(), core = createCore({ ...s, masters: [], cycles: [], pending: {}, operators: [] }), gl = core.get().users.find((u) => u.role === 'GL')
  core.act(gl, 'importSteps', { jobId: 'panoramic', model: 'Avanza', name: 'Prepare Glass', file: 'uji.csv', use: true, steps: [1, 2, 3].map((n) => ({ name: `Langkah ${n}`, target: 1, hand: 'any' })) })
  const id = core.act(gl, 'newMaster', { jobId: 'panoramic', model: 'Avanza', dur: 10 })
  for (const k of [0, 1, 2]) core.act(gl, 'saveSeg', { id, k, patch: { s: k, e: k + 1, area: { x: 0.1 + k * 0.3, y: 0.1, w: 0.2, h: 0.2 } } })
  core.act(gl, 'sendMaster', { id }); core.act(gl, 'approve', { id })
  core.act(gl, 'selectModel', { jobId: 'panoramic', model: 'Avanza' })
  let at = Date.now() - 300000
  const bad = []
  /** k: area yang dipegang, null berarti di luar. */
  const play = (...plan) => { for (const [sec, k] of plan) for (let i = 0; i < sec * 10; i++) { at += 100; const p = k == null ? { x: 0.02, y: 0.9 } : { x: 0.2 + k * 0.3, y: 0.2 }; const r = core.ingest({ type: 'frame', jobId: 'panoramic', at, left: p, right: p }); if (r.bad) bad.push(...r.bad) } }
  return { core, gl, play, bad }
}
test('dari titik tangan sampai riwayat: siklus benar OK, langkah terlewat NG dan minta klip', () => {
  const { core, play, bad } = trial()
  play([1, 0], [0.5, null], [1, 1], [0.5, null], [1, 2], [2, null])
  play([1, 0], [1.5, null], [1, 2], [2, null])
  assert.deepEqual(core.get().cycles.map((c) => c.steps.map((x) => x.res).join()), ['ok,ok,ok', 'ok,ng,ok'])
  assert.deepEqual(bad.map((b) => [b.cycleId, b.i]), [[core.get().cycles[1].id, 1]])
})
test('siklus yang macet: lebih dari separuh jalan dinilai, selain itu dibuang dengan pemberitahuan', () => {
  const a = trial()
  a.play([1, 0], [65, null])
  assert.equal(a.core.get().cycles.length, 0)
  assert.equal(a.core.live.panoramic, undefined)
  const b = trial()
  b.play([1, 0], [0.5, null], [1, 1], [65, null])
  assert.equal(b.core.get().cycles.at(-1).steps.map((x) => x.res).join(), 'ok,ok,ng')
})
test('operator manual dan tombol selesaikan atau batalkan siklus', () => {
  const { core, gl, play } = trial()
  core.act(gl, 'setOperator', { jobId: 'panoramic', name: 'Operator Uji', nik: '', shift: '' })
  play([1, 0])
  assert.ok(core.live.panoramic.operatorId)
  core.act(gl, 'stopCycle', { jobId: 'panoramic', judge: false })
  assert.equal(core.get().cycles.length, 0)
  play([1, null], [1, 0])
  core.act(gl, 'stopCycle', { jobId: 'panoramic', judge: true })
  assert.equal(core.get().cycles.length, 1)
  core.act(gl, 'setOperator', { jobId: 'panoramic', id: null })
  assert.equal(core.get().operators.filter((o) => o.on).length, 0)
  assert.throws(() => core.act(core.get().users.find((u) => u.role === 'Pemantau'), 'stopCycle', { jobId: 'panoramic' }), /./)
})
