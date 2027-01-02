import test from 'node:test'
import assert from 'node:assert/strict'
import { createTracker, sameArea } from '../src/tracker.js'
import { DEFAULT_RULES } from '../src/logic.js'

const A = [0.1, 0.4, 0.7].map((x) => ({ x, y: 0.1, w: 0.2, h: 0.2 })), seg = (k, o) => ({ area: A[k], hand: 'any', minSec: 0.5, target: 2, when: 'tangan', ...o })
/** plan: [[detik, posisi area atau null (di luar) atau 'hilang', objek?], ...] */
function run(segs, plan) {
  const T = createTracker(segs, DEFAULT_RULES), out = []
  let at = 0
  for (const [sec, k, obj] of plan) for (let i = 0; i < sec * 10; i++) {
    at += 100
    const p = k === 'hilang' ? null : k == null ? { x: 0.02, y: 0.9 } : { x: A[k].x + 0.1, y: 0.2 }
    for (const e of T.frame({ at, left: p, right: p, objects: obj == null ? [] : [{ label: obj, ...A[0] }] })) out.push(e)
  }
  return out
}
const names = (l) => l.map((e) => e.type + (e.step || '')).join(' ')

test('urutan normal: langkah mulai saat tangan masuk area, selesai saat keluar', () => {
  const r = run([seg(0), seg(1), seg(2)], [[1, null], [2, 0], [0.3, null], [2, 1], [2, null], [2, 2], [2, null]])
  assert.equal(names(r), 'start step1 step-end1 step2 step-end2 step3 step-end3 end')
  assert.ok(r[2].obs.left > 1.5)
})
test('langkah jauh yang hanya tersentuh sebentar tidak dianggap terlewat', () => {
  assert.equal(names(run([seg(0), seg(1), seg(2)], [[2, 0], [2, null], [0.5, 2], [1, null], [2, 1]])), 'start step1 step-end1 step2')
})
test('langkah terlewat kalau langkah sesudahnya terdeteksi cukup lama', () => {
  assert.equal(names(run([seg(0), seg(1), seg(2)], [[2, 0], [2, null], [3, 2], [2, null]])), 'start step1 step-end1 step3 step-end3 end')
})
test('siklus tidak dimulai dari tengah', () => assert.equal(names(run([seg(0), seg(1)], [[5, 1]])), ''))
test('area yang sama berpindah setelah target waktu, atau saat objeknya muncul', () => {
  const two = run([seg(0), seg(0, { target: 1 })], [[3.5, 0], [2, null]])
  assert.equal(names(two), 'start step1 step-end1 step2 step-end2 end')
  assert.ok(Math.abs(two[2].dur - 2) < 0.2)
  const obj = run([seg(0, { target: 9 }), seg(0, { when: 'objek', obj: 'l9' })], [[1, 0], [1, 0, 'l9'], [2, null]])
  assert.ok(Math.abs(obj[2].dur - 1) < 0.2)
})
test('langkah "langsung sesudahnya" mulai tanpa menunggu tangan', () => {
  assert.equal(names(run([seg(0), seg(1, { when: 'urut' })], [[1, 0], [1.2, null]])), 'start step1 step-end1 step2')
})
test('tangan hilang dicatat, bukan dianggap di luar', () => {
  const r = run([seg(0), seg(1)], [[0.3, 0], [2, 'hilang'], [2, 1]])
  assert.equal(names(r).startsWith('start step1 step-end1 step2'), true)
  assert.ok(r[2].obs.hiddenLeft > 1.5)
})
test('area berurutan yang hampir sama ditandai', () => assert.deepEqual(sameArea([seg(0), seg(0), seg(1), seg(1, { when: 'objek' })]), [1]))
test('langkah singkat tetap terhitung terlewat walau kurang dari skipSec', () => {
  const s = [seg(0), seg(1), seg(2, { target: 1 })]
  assert.equal(names(run(s, [[2, 0], [2, null], [1, 2], [2, null]])), 'start step1 step-end1 step3 step-end3 end')
})
test('operator kembali ke langkah 1: siklus lama ditutup, yang terlewat tetap ketahuan', () => {
  const r = run([seg(0), seg(1), seg(2)], [[2, 0], [2, null], [0.9, 2], [2, null], [2, 0]])
  assert.equal(names(r), 'start step1 step-end1 step3 step-end3 end')
  assert.ok(r[4].obs.left > 0.5)
})
test('mengulang langkah 1 tidak memotong siklus kalau langkah lebih jauh belum terlihat', () => {
  assert.equal(names(run([seg(0), seg(1), seg(2)], [[2, 0], [2, null], [3, 0], [1, null], [2, 1]])), 'start step1 step-end1 step2')
})
test('langkah terakhir tidak selesai lalu operator mulai lagi: siklus ditutup, bukan disambung ke mobil berikutnya', () => {
  const r = run([seg(0), seg(1)], [[2, 0], [2, null], [0.3, 1], [1.5, null], [2, 0]])
  assert.equal(names(r), 'start step1 step-end1 step2 step-end2 end')
  assert.ok(r[4].obs.left < 0.5)
})
