// Membaca urutan kerja dari file CSV hasil ekspor sistem standar kerja (dipisah tab, koma, atau titik koma).

function table(text) {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined)
  const sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows = [[]]
  let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++ } else quoted = false } else if (c === '"' && !cell) quoted = true
    else if (c === sep) { rows.at(-1).push(cell); cell = '' } else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]) } else if (c !== '\r') cell += c
  }
  rows.at(-1).push(cell)
  return rows.filter((r) => r.some((x) => x.trim()))
}

const clean = (t = '') => t.replace(/\s+/g, ' ').trim()
const key = (t) => t.toLowerCase().replace(/[^a-z]/g, '')
const COLS = { process: ['namaproses'], takt: ['takttime'], verb: ['katakerja'], element: ['namaelemenkerja', 'elemenkerja'], variant: ['komentar'], sec: ['kerja', 'kerjadetik', 'waktukerja', 'waktukerjadetik'], eis: ['noeis'] }

/** Mengembalikan { process, takt, steps }. Melempar Error berisi alasan yang bisa dibaca pengguna. */
export function parseSequence(buffer) {
  const b = new Uint8Array(buffer)
  if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('Ini file Excel (.xlsx). Buka di Excel, simpan sebagai CSV, lalu pilih file CSV itu.')
  const [head, ...rows] = table(new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(b))
  const names = (head || []).map(key), at = Object.fromEntries(Object.entries(COLS).map(([k, l]) => [k, names.findIndex((n) => l.includes(n))]))
  const miss = [['element', 'Nama Elemen Kerja'], ['sec', 'Kerja']].filter(([k]) => at[k] < 0).map(([, t]) => t)
  if (miss.length) throw new Error(`Kolom ${miss.join(' dan ')} tidak ada di file ini.`)
  const get = (r, k) => (at[k] < 0 ? '' : clean(r[at[k]]))
  const steps = rows.filter((r) => get(r, 'element')).map((r, i) => {
    const target = parseFloat(get(r, 'sec').replace(',', '.')), variant = get(r, 'variant'), eis = get(r, 'eis')
    if (!(target > 0)) throw new Error(`Waktu kerja di langkah ${i + 1} kosong atau bukan angka.`)
    // file standar kerja tidak menyebut tangan mana, jadi diatur lagi saat anotasi
    return { name: clean(`${get(r, 'verb')} ${get(r, 'element')}`), target, hand: 'any', ...(variant && variant.toUpperCase() !== 'ALL' && { variant }), ...(eis && { eis }) }
  })
  if (!steps.length) throw new Error('Tidak ada langkah kerja di file ini.')
  const process = get(rows[0], 'process').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase())
  return { process, takt: parseFloat(get(rows[0], 'takt').replace(',', '.')) || null, steps }
}
/** Menebak model kendaraan dari nama file. */
export const guessModel = (file, models) => models.find((m) => [m, ...({ Avanza: ['avz'], 'Yaris Cross': ['yc'] }[m] || [])].some((w) => new RegExp(`(^|[^a-z])${w.toLowerCase().replace(' ', '[ _-]?')}([^a-z]|$)`).test(file.toLowerCase())))
