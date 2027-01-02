// Sertifikat buatan sendiri untuk jaringan lokal. Browser tablet hanya membuka kamera di alamat https.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const addresses = () => Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4').map((i) => i.address).sort()
export async function lanCert(dir) {
  const file = path.join(dir, 'sertifikat.json'), ips = addresses()
  if (existsSync(file)) { const c = JSON.parse(readFileSync(file)); if (c.until > Date.now() + 86400000 && ips.every((x) => c.ips.includes(x))) return { key: c.key, cert: c.cert } }
  const { generate } = await import('selfsigned')
  const until = Date.now() + 365 * 86400000
  const p = await generate([{ name: 'commonName', value: 'QualityCheckAI' }], { keyType: 'ec', algorithm: 'sha256', notAfterDate: new Date(until), extensions: [{ name: 'basicConstraints', cA: false }, { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...ips.map((ip) => ({ type: 7, ip }))] }] })
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify({ until, ips, key: p.private, cert: p.cert }), { mode: 0o600 })
  return { key: p.private, cert: p.cert }
}
