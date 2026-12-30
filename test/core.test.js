import test from 'node:test'
import assert from 'node:assert/strict'
import { createCore } from '../src/core.js'
import { seed } from '../src/data.js'

const ok = { left: 5, right: 5 }
const make = () => { const core = createCore(seed()); const send = (type, x = {}) => core.ingest({ type, jobId: 'panoramic', ...x }); return { core, send } }

test('hasil AI: siklus lengkap masuk riwayat, langkah kurang jadi NG', () => {
  const { core, send } = make(), before = core.get().cycles.length
  send('start')
  for (let step = 1; step <= 8; step++) { send('step', { step, conf: 90 }); send('step-end', { step, dur: 5, obs: step === 3 ? { left: 0.1, right: 5 } : ok }) }
  assert.deepEqual(send('step-end', { step: 8, dur: 5, obs: ok, type: 'end' }).results, ['ok', 'ok', 'ng', 'ok', 'ok', 'ok', 'ok', 'ok'])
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
  assert.equal(send('step-end', { step: 1, dur: 5, obs: { left: 0, right: 5, hiddenLeft: 2 } }).results[0], 'cek')
  core.act(gl, 'decide', { cycleId, i: 0, res: 'ok' })
  send('end')
  assert.equal(core.get().cycles.at(-1).steps[0].decision.res, 'ok')
})
test('model tanpa master tidak dinilai, kamera mati memutus siklus', () => {
  const { core, send } = make()
  assert.throws(() => send('start', { model: 'Veloz' }), /belum siap/)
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
  const { core } = make()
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
