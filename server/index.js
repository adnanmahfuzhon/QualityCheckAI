import path from 'node:path'
import { createApp } from './app.js'

const root = path.join(import.meta.dirname, '..')
const demo = process.argv.includes('--demo')
const port = +(process.env.PORT || 8080)
const app = await createApp({ dataDir: process.env.DATA_DIR || path.join(root, 'data'), dist: path.join(root, 'dist'), demo, password: process.env.INITIAL_PASSWORD, aiKey: process.env.AI_KEY, henkatenKey: process.env.HENKATEN_KEY, manifestKey: process.env.MANIFEST_KEY, https: process.env.HTTPS === '1' })
app.server.listen(port, () => {
  console.log(`QualityCheckAI berjalan di http://localhost:${port}${demo ? ' (data contoh, AI simulasi)' : ''}`)
  if (app.first) console.log(`Kata sandi awal${demo ? ' semua pengguna contoh (sinta, hendra, mira, arif, lina)' : ' untuk pengguna "admin", wajib diganti saat pertama masuk'}: ${app.first}`)
})
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await app.close(); process.exit(0) })
