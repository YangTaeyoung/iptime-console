import { createPublicKey, verify } from 'node:crypto'

const CERTS_TTL = 6 * 60 * 60_000

/** Cloudflare Access 가 붙인 Cf-Access-Jwt-Assertion 을 검증하고 이메일을 돌려준다. */
export class AccessVerifier {
  constructor({ team, aud }) {
    this.team = team
    this.aud = aud
    this.keys = new Map()
    this.fetchedAt = 0
  }

  get configured() {
    return Boolean(this.team && this.aud)
  }

  async loadKeys(force = false) {
    if (!force && this.keys.size && Date.now() - this.fetchedAt < CERTS_TTL) return
    const res = await fetch(`https://${this.team}.cloudflareaccess.com/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`Access 인증서를 받지 못했습니다 (HTTP ${res.status})`)
    const { keys } = await res.json()
    this.keys = new Map(keys.map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]))
    this.fetchedAt = Date.now()
  }

  /** 유효하면 이메일, 아니면 null. */
  async email(token) {
    if (!this.configured || typeof token !== 'string') return null
    const parts = token.split('.')
    if (parts.length !== 3) return null
    let header, payload
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
      payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    } catch {
      return null
    }
    if (header.alg !== 'RS256') return null
    if (!this.keys.has(header.kid)) await this.loadKeys(true)
    const key = this.keys.get(header.kid)
    if (!key) return null
    const ok = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))
    if (!ok) return null
    const now = Date.now() / 1000
    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
    if (!auds.includes(this.aud)) return null
    if (payload.iss !== `https://${this.team}.cloudflareaccess.com`) return null
    if (typeof payload.exp !== 'number' || payload.exp < now) return null
    if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return null
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : null
  }
}
