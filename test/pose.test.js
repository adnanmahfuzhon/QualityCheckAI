import test from 'node:test'
import assert from 'node:assert/strict'
import { palm, pickPerson, areaFrom, shiftOf } from '../src/pose/geometry.js'
import { pack, unpack } from '../src/clip.js'

/** Orang berukuran h di titik x: semua titik di kotak itu, tangan di kiri dan kanan. */
const person = (x, h = 0.5, v = 1) => Array.from({ length: 33 }, (_, i) => ({ x: x + ([15, 17, 19].includes(i) ? 0.1 : [16, 18, 20].includes(i) ? -0.1 : (i % 3 - 1) * 0.05), y: 0.2 + (h * i) / 33, visibility: v }))

test('telapak tangan: tidak terlihat atau di luar gambar berarti null', () => {
  assert.ok(Math.abs(palm(person(0.5), 'left').x - 0.6) < 1e-6)
  assert.equal(palm(person(0.5, 0.5, 0.2), 'left'), null)
  assert.equal(palm(person(0.95), 'left'), null)
})
test('operator tetap diikuti walau ada orang lain yang lebih besar', () => {
  const a = person(0.3, 0.5), b = person(0.8, 0.7)
  assert.equal(pickPerson([a, b]).points, b)
  assert.equal(pickPerson([a, b], { x: 0.3, y: 0.45 }).points, a)
  assert.equal(pickPerson([]), null)
})
test('saran area membungkus titik tangan dan kosong kalau tangan jarang terlihat', () => {
  const l = Array.from({ length: 10 }, (_, i) => ({ x: 0.5 + i * 0.01, y: 0.4 })), a = areaFrom(l, 10)
  assert.ok(a.x < 0.5 && a.x + a.w > 0.59 && a.y < 0.4 && a.y + a.h > 0.4)
  assert.equal(areaFrom(l.slice(0, 2), 12), null)
})
test('pergeseran kamera terdeteksi, gambar yang sama tidak', () => {
  const w = 96, h = 54, make = (dx) => { const g = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.floor((x - dx + 200) / 7), v = Math.floor(y / 6); g[y * w + x] = (u * 73 + v * 151 + u * v * 37) % 256 } return g }
  const same = shiftOf(make(0), make(0), w, h), moved = shiftOf(make(0), make(5), w, h)
  assert.equal(same.sure, false)
  assert.equal(moved.sure, true)
  assert.ok(Math.abs(moved.move - 5 / w) < 0.001)
  assert.equal(shiftOf(new Uint8Array(w * h), make(0), w, h), null)
})
test('klip: gambar dan titik tubuh utuh setelah dibungkus dan dibuka', async () => {
  const f = [0, 100, 200].map((t) => ({ at: 5000 + t, blob: new Blob([`gambar${t}`]), pose: { l: [t, 1] } })), r = await unpack(pack(f))
  assert.deepEqual(r.map((x) => x.t), [0, 100, 200])
  assert.equal(await r[1].blob.text(), 'gambar100')
  assert.deepEqual(r[2].pose, { l: [200, 1] })
  assert.ok((await unpack(pack(Array.from({ length: 300 }, (_, i) => ({ at: i, blob: new Blob(['x']), pose: null }))))).length <= 120)
})
