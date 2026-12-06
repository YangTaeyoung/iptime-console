import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const PREFIX = 'ipt_'

const sha256 = (s) => createHash('sha256').update(s).digest()

/** 에이전트별 접속 토큰. 원문은 발급 순간에만 돌려주고 파일에는 해시만 남긴다. */
export class TokenStore {
  constructor(file) {
    this.file = file
    this.items = []
    this.dirty = false
  }

  async load() {
    try {
      this.items = JSON.parse(await readFile(this.file, 'utf8')).tokens ?? []
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      this.items = []
    }
  }

  async save() {
    await mkdir(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify({ tokens: this.items }, null, 2), { mode: 0o600 })
    await rename(tmp, this.file)
    this.dirty = false
  }

  list() {
    return this.items.map(({ hash: _hash, ...rest }) => rest)
  }

  async create({ name, client, scope }) {
    const secret = PREFIX + randomBytes(24).toString('base64url')
    const item = {
      id: randomUUID(),
      name: String(name).slice(0, 60),
      client: String(client).slice(0, 40),
      scope: scope === 'write' ? 'write' : 'read',
      hint: secret.slice(-4),
      hash: sha256(secret).toString('hex'),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    }
    this.items.push(item)
    await this.save()
    const { hash: _hash, ...pub } = item
    return { ...pub, token: secret }
  }

  async revoke(id) {
    const before = this.items.length
    this.items = this.items.filter((t) => t.id !== id)
    if (this.items.length === before) return false
    await this.save()
    return true
  }

  /** 토큰 원문을 확인하고 해당 항목을 돌려준다. 마지막 사용 시각은 메모리에서 갱신하고 주기적으로 저장한다. */
  verify(secret) {
    if (typeof secret !== 'string' || !secret.startsWith(PREFIX)) return null
    const h = sha256(secret)
    const hit = this.items.find((t) => timingSafeEqual(Buffer.from(t.hash, 'hex'), h))
    if (!hit) return null
    hit.lastUsedAt = new Date().toISOString()
    this.dirty = true
    return hit
  }
}
