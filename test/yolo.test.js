import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, toInput } from '../src/yolo/decode.js'
import { coco, split, accepted, zip } from '../src/dataset.js'

test('keluaran YOLOX jadi kotak, kotak ganda dibuang', () => {
  const size = 32, width = 7, data = new Float32Array((16 + 4 + 1) * width)
  // dua kotak hampir sama di petak stride 16, kelas 1
  for (const [row, dx] of [[16, 1], [17, 0.05]]) data.set([dx, 1, 0, 0, 0.9, 0.1, 0.9 - (row - 16) * 0.1], row * width)
  const r = decode(data, [1, 21, width], size)
  assert.equal(r.length, 1)
  assert.deepEqual([r[0].c, r[0].x, r[0].y, r[0].w, r[0].h].map((v) => +v.toFixed(3)), [1, 0.25, 0.25, 0.5, 0.5])
})
test('masukan YOLOX berurutan biru, hijau, merah', () => assert.deepEqual([...toInput(new Uint8Array([1, 2, 3, 255]), 1)], [3, 2, 1]))
test('data latih: hanya kotak yang diterima, satuan piksel, nomor kelas mulai 1', () => {
  const box = { label: 'b', x: 0.5, y: 0.5, w: 0.25, h: 0.5 }
  assert.deepEqual(accepted({ boxes: [box, { ...box, draft: true }] }), [box])
  const d = coco([{ file: 'a.jpg', width: 200, height: 100, boxes: [box] }], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }])
  assert.deepEqual([d.annotations[0].category_id, d.annotations[0].bbox], [2, [100, 50, 50, 50]])
  assert.deepEqual(split([1, 2, 3, 4, 5, 6]), [[1, 2, 3, 4, 6], [5]])
})
test('zip bisa dibaca: tanda, jumlah berkas, dan CRC benar', async () => {
  const v = new DataView(await zip([{ name: 'a.txt', data: new TextEncoder().encode('123456789') }]).arrayBuffer())
  assert.equal(v.getUint32(14, true), 0xcbf43926)
  assert.equal(v.getUint16(v.byteLength - 12, true), 1)
})
