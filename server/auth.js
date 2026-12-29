import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { fail } from '../src/core.js'

const kdf = promisify(scrypt)
const OPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }
const HOURS = 12
const sha = (t) => createHash('sha256').update(t).digest('hex')

export async function hash(password) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await kdf(password, salt, 32, OPT)).toString('hex')}`
}
async function verify(password, stored) {
  const [salt, want] = stored.split(':').map((x) => Buffer.from(x, 'hex'))
  return timingSafeEqual(await kdf(password, salt, 32, OPT), want)
}
export const sameKey = (a, b) => timingSafeEqual(Buffer.from(sha(a || '')), Buffer.from(sha(b || '')))
export const checkPassword = (p) => { if (typeof p !== 'string' || p.length < 8 || p.length > 200) fail('Kata sandi minimal 8 huruf.') }

export function createAuth(db) {
  const tries = new Map()
  // Dipakai saat nama masuk tidak ada, supaya lama jawabannya sama.
  const dummy = hash(randomBytes(8).toString('hex'))
  const hit = (k, max) => {
    const now = Date.now(), t = tries.get(k)
    if (!t || t.until < now) { if (tries.size > 5000) tries.clear(); tries.set(k, { n: 1, until: now + 300000 }); return }
    if (++t.n > max) fail('Terlalu banyak percobaan. Coba lagi 5 menit lagi.', 429)
  }
  const get = db.prepare('SELECT * FROM auth WHERE user_id=?')
  return {
    has: (id) => !!get.get(id),
    mustChange: (id) => !!get.get(id)?.must_change,
    async login(users, username, password, ip) {
      const name = String(username || '').trim().toLowerCase()
      hit('ip:' + ip, 60)
      hit('u:' + ip + name, 6)
      const u = users.find((x) => x.username === name && !x.off), a = u && get.get(u.id)
      const good = await verify(String(password || '').slice(0, 200), a?.hash || (await dummy))
      if (!a || !good) fail('Nama masuk atau kata sandi salah.', 401)
      tries.delete('u:' + ip + name)
      const token = randomBytes(32).toString('base64url')
      db.prepare('DELETE FROM session WHERE expires<?').run(Date.now())
      db.prepare('INSERT INTO session VALUES(?,?,?)').run(sha(token), u.id, Date.now() + HOURS * 3600000)
      return { token, user: u, maxAge: HOURS * 3600 }
    },
    userId: (token) => token && db.prepare('SELECT user_id FROM session WHERE token=? AND expires>?').get(sha(token), Date.now())?.user_id,
    logout: (token) => token && db.prepare('DELETE FROM session WHERE token=?').run(sha(token)),
    kick: (id, but = '') => db.prepare('DELETE FROM session WHERE user_id=? AND token<>?').run(id, but && sha(but)),
    async setPassword(id, password, mustChange) {
      checkPassword(password)
      const h = await hash(password)
      db.prepare('INSERT INTO auth VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash, must_change=excluded.must_change').run(id, h, mustChange ? 1 : 0)
    },
    async change(id, old, next) {
      hit('c:' + id, 6)
      if (!(await verify(String(old || '').slice(0, 200), get.get(id).hash))) fail('Kata sandi lama salah.', 403)
      if (old === next) fail('Kata sandi baru harus berbeda.')
      await this.setPassword(id, next, false)
    },
  }
}
