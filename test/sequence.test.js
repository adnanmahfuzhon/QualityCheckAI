import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSequence, guessModel } from '../src/sequence.js'

const head = ['Nama proses', 'TaktTime', 'No.', 'Kata kerja', 'Nama Elemen Kerja', 'Komentar', 'PosisiKerja', 'Kerja', 'No. EIS']
const rows = [head, ['SIAPKAN KACA', '60.0', '   1', 'Ambil', 'Kaca  "A"', 'ALL', 'X', '   2.5', 'E1'], ['SIAPKAN KACA', '60.0', '   2', 'Check ', 'Primer, sisi kiri', 'W/Atap', 'X', '0.5', '']]
const file = (sep) => rows.map((r) => r.map((x) => `"${x.replaceAll('"', '""')}"`).join(sep)).join('\r\n') + '\r\n'
const want = { process: 'Siapkan Kaca', takt: 60, steps: [{ name: 'Ambil Kaca "A"', target: 2.5, hand: 'any', eis: 'E1' }, { name: 'Check Primer, sisi kiri', target: 0.5, hand: 'any', variant: 'W/Atap' }] }

test('membaca CSV UTF-16 dipisah tab dan UTF-8 dipisah koma', () => {
  assert.deepEqual(parseSequence(Buffer.from('\ufeff' + file('\t'), 'utf16le')), want)
  assert.deepEqual(parseSequence(Buffer.from('\ufeff' + file(','))), want)
})
test('file yang salah dijelaskan', () => {
  assert.throws(() => parseSequence(Buffer.from('PK\x03\x04')), /simpan sebagai CSV/)
  assert.throws(() => parseSequence(Buffer.from('a,b\n1,2')), /Nama Elemen Kerja dan Kerja/)
  assert.throws(() => parseSequence(Buffer.from('Nama Elemen Kerja;Kerja\nAmbil;x')), /langkah 1/)
})
test('menebak model dari nama file', () => {
  assert.deepEqual(['Kerja Avz.csv', 'kerja_YC.csv', 'yaris cross.csv', 'lain.csv'].map((f) => guessModel(f, ['Avanza', 'Yaris Cross'])), ['Avanza', 'Yaris Cross', 'Yaris Cross', undefined])
})
