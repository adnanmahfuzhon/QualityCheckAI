import test from 'node:test'
import assert from 'node:assert/strict'
import { createCore } from '../src/core.js'
import { seed } from '../src/data.js'
import { stepsOf } from '../src/logic.js'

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
})

const gl = (core) => core.get().users.find((u) => u.role === 'GL')
const work = [{ name: 'Ambil kaca', target: 2.5, hand: 'any' }, { name: 'Cek primer', target: 0.5, hand: 'any', variant: 'W/Panoramic' }]
test('urutan kerja diganti per model, master lama jadi riwayat', () => {
  const { core, send } = make(), user = gl(core), arg = { jobId: 'panoramic', model: 'Avanza', steps: work }
  assert.throws(() => core.act(user, 'saveSteps', arg), /dikunci/)
  core.act(user, 'saveSteps', { ...arg, name: 'Kaca atap', replace: true })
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
  core.act(user, 'saveSteps', { jobId: 'panoramic', model: 'Avanza', steps: work, replace: true })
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
