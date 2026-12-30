import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/logic.js'

const o = (x) => ({ left: 0, right: 0, hiddenLeft: 0, hiddenRight: 0, ...x })

test('kedua tangan cukup lama di area berarti OK', () => {
  assert.equal(L.judgeStep(o({ left: 0.5, right: 2 }), 'both').res, 'ok')
})
test('kurang dari 0,5 detik berarti NG', () => {
  assert.equal(L.judgeStep(o({ left: 0.4, right: 2 }), 'both').res, 'ng')
})
test('tangan tidak terlihat berarti perlu dicek, bukan OK', () => {
  assert.equal(L.judgeStep(o({ right: 2, hiddenLeft: 1.9 }), 'both').res, 'cek')
})
test('satu tangan tersembunyi tapi tangan lain jelas kurang tetap NG', () => {
  assert.equal(L.judgeStep(o({ hiddenLeft: 2, right: 0.1 }), 'both').res, 'ng')
})
test('hanya tangan yang wajib yang dihitung', () => {
  assert.equal(L.judgeStep(o({ right: 1 }), 'right').res, 'ok')
  assert.equal(L.judgeStep(o({ right: 1 }), 'left').res, 'ng')
  assert.equal(L.judgeStep(o({ left: 1 }), 'any').res, 'ok')
})
test('langkah terlewat berarti NG', () => {
  assert.equal(L.judgeStep(o({ skipped: true, left: 5, right: 5 }), 'both').res, 'ng')
})
test('keputusan GL menang atas AI dan menentukan hasil siklus', () => {
  const ok = { res: 'ok' }
  assert.equal(L.cycleResult([ok, ok]), 'ok')
  assert.equal(L.cycleResult([ok, { res: 'cek' }]), 'cek')
  assert.equal(L.cycleResult([{ res: 'cek' }, { res: 'ng' }]), 'ng')
  assert.equal(L.cycleResult([ok, { res: 'ng', decision: { res: 'ok' } }]), 'ok')
  assert.equal(L.cycleResult([ok, { res: 'cek', decision: { res: 'ng' } }]), 'ng')
})
test('GL diingatkan setelah 15 menit dan naik ke SH setelah 30 menit', () => {
  const m = 60000
  assert.deepEqual([14, 15, 29, 30].map((x) => L.escalation(0, x * m)), [0, 1, 1, 2])
})
test('master baru menggantikan master lama hanya untuk job dan model yang sama', () => {
  const ms = [
    { id: 1, jobId: 'a', model: 'X', status: 'approved' },
    { id: 2, jobId: 'a', model: 'X', status: 'review' },
    { id: 3, jobId: 'a', model: 'Y', status: 'approved' },
  ]
  const r = L.approveMaster(ms, 2, 'GL', 1)
  assert.deepEqual(r.map((m) => m.status), ['archived', 'approved', 'approved'])
  assert.equal(L.activeMaster(r, 'a', 'X').id, 2)
})
test('draf tidak bisa langsung disetujui', () => {
  const ms = [{ id: 1, jobId: 'a', model: 'X', status: 'draft' }]
  assert.equal(L.approveMaster(ms, 1, 'GL', 1)[0].status, 'draft')
})
test('job siap hanya kalau kamera menyala dan master disetujui', () => {
  const s = { jobs: [{ id: 'a', steps: { X: [{}], Y: [{}] } }], cameras: [{ jobId: 'a', on: true, ref: 1 }], masters: [{ jobId: 'a', model: 'X', status: 'approved' }] }
  assert.equal(L.readiness(s, 'a', 'X').ready, true)
  assert.equal(L.readiness(s, 'a', 'Y').ready, false)
  assert.equal(L.readiness({ ...s, cameras: [{ jobId: 'a', on: false, ref: 1 }] }, 'a', 'X').ready, false)
  assert.equal(L.readiness({ ...s, cameras: [] }, 'a', 'X').ready, false)
})
test('anotasi harus lengkap dan berurutan', () => {
  const steps = [{}, {}], area = { x: 0, y: 0, w: 1, h: 1 }
  assert.equal(L.annotationIssues([{ s: 0, e: 2, area }, { s: 2, e: 4, area }], steps).length, 0)
  assert.equal(L.annotationIssues([{ s: 0, e: 2, area }], steps).length, 1)
  assert.equal(L.annotationIssues([{ s: 0, e: 3, area }, { s: 2, e: 4, area }], steps).length, 1)
  assert.equal(L.annotationIssues([{ s: 0, e: 2 }, { s: 2, e: 4, area }], steps).length, 1)
})
test('hak akses sesuai peran', () => {
  assert.equal(L.can({ role: 'GL' }, 'putuskan'), true)
  assert.equal(L.can({ role: 'Admin' }, 'putuskan'), false)
  assert.equal(L.can({ role: 'Pemantau' }, 'anotasi'), false)
  assert.equal(L.can({ role: 'GL' }, 'atur'), false)
})
test('kelonggaran area 5 persen', () => {
  const a = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 }
  assert.equal(L.inArea({ x: 0.61, y: 0.3 }, a, 5), true)
  assert.equal(L.inArea({ x: 0.63, y: 0.3 }, a, 5), false)
})
test('menu sesuai peran', () => {
  const m = (role) => Object.keys(L.MENUS).filter((k) => L.opens({ role }, k))
  assert.deepEqual(m('Pemantau'), ['live', 'riwayat'])
  assert.equal(m('GL').includes('pengguna') || m('GL').includes('model'), false)
  assert.equal(m('Admin').includes('model'), true)
})
test('CT judgement: di bawah takt time OK, di atasnya NG', () => assert.deepEqual([100, 144, 144.1].map((d) => L.ctJudge(d, 144)), ['ok', 'ok', 'ng']))
