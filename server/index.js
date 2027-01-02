import path from 'node:path'
import os from 'node:os'
import { lanCert } from './tls.js'
import { createApp } from './app.js'

const root = path.join(import.meta.dirname, '..')
const demo = process.argv.includes('--demo')
const port = +(process.env.PORT || 8080)
const dataDir = process.env.DATA_DIR || path.join(root, 'data'), lan = process.argv.includes('--tablet')
const app = await createApp({ dataDir, tls: lan ? await lanCert(dataDir) : null, dist: path.join(root, 'dist'), demo, password: process.env.INITIAL_PASSWORD, aiKey: process.env.AI_KEY, henkatenKey: process.env.HENKATEN_KEY, manifestKey: process.env.MANIFEST_KEY, https: lan || process.env.HTTPS === '1' })
app.server.listen(port, () => {
  console.log(`QualityCheckAI berjalan di ${lan ? 'https' : 'http'}://localhost:${port}${demo ? ' (data contoh, AI simulasi)' : ''}`)
  if (lan) for (const i of Object.values(os.networkInterfaces()).flat()) if (i.family === 'IPv4' && !i.internal) console.log(`Dari tablet di jaringan yang sama: https://${i.address}:${port}`)
  if (app.first) console.log(`Kata sandi awal${demo ? ' semua pengguna contoh (sinta, hendra, mira, arif, lina)' : ' untuk pengguna "admin", wajib diganti saat pertama masuk'}: ${app.first}`)
})
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await app.close(); process.exit(0) })
