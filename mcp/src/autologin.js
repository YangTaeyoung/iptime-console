import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readJson, writeJson } from './store.js'

export const AUTOLOGIN_COOKIE = 'iptime_auto'
export const AUTOLOGIN_DAYS = 30

const sha256 = (s) => createHash('sha256').update(s).digest('hex')

/** 브라우저별 자동 로그인 토큰. 파일에는 해시만 남고, 마지막 사용 뒤 AUTOLOGIN_DAYS 가 지나면 만료된다. */
export class AutoLoginStore {
  constructor(file) {
    this.file = file
    this.items = []
  }

  async load() {
    this.items = (await readJson(this.file, { items: [] })).items ?? []
    this.prune()
  }

  save() {
    return writeJson(this.file, { items: this.items }, 0o600)
  }

  prune() {
    const cutoff = Date.now() - AUTOLOGIN_DAYS * 86_400_000
    this.items = this.items.filter((t) => Date.parse(t.lastUsedAt ?? t.createdAt) > cutoff)
  }

  list() {
    this.prune()
    return this.items.map(({ hash: _hash, ...rest }) => rest)
  }

  async create({ email, device }) {
    const secret = randomBytes(32).toString('base64url')
    const now = new Date().toISOString()
    this.items.push({ id: randomUUID(), email, device: String(device ?? '').slice(0, 80), hash: sha256(secret), createdAt: now, lastUsedAt: now })
    await this.save()
    return secret
  }

  /** 토큰과 Access 이메일이 함께 맞으면 항목을 돌려주고 사용 시각을 갱신한다. */
  async use(secret, email) {
    if (typeof secret !== 'string' || !secret) return null
    this.prune()
    const h = sha256(secret)
    const hit = this.items.find((t) => t.hash === h)
    if (!hit || hit.email !== email) return null
    hit.lastUsedAt = new Date().toISOString()
    await this.save()
    return hit
  }

  async revokeSecret(secret) {
    if (typeof secret !== 'string' || !secret) return false
    const h = sha256(secret)
    return this.revokeWhere((t) => t.hash === h)
  }

  async revoke(id) {
    return this.revokeWhere((t) => t.id === id)
  }

  async revokeWhere(pred) {
    const before = this.items.length
    this.items = this.items.filter((t) => !pred(t))
    if (this.items.length === before) return false
    await this.save()
    return true
  }
}
