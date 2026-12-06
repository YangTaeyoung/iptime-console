import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './store.js'

/** 제조사 표. scripts/build-oui.mjs 로 만든다. 없으면 제조사를 비워 둔다. */
const OUI_FILE = new URL('../data/oui.json', import.meta.url)

/** 두 번째 16진 자리가 2·6·A·E 면 기기가 임의로 만든 주소(사생활 보호용)다. */
export const isRandomMac = (mac) => /^.[26AE]/i.test(mac)

/**
 * 기기 장부: 사용자가 붙인 별명, 처음·마지막으로 본 시각, 제조사 추정.
 * 처음 보는 MAC 이 나타나면 onNew 를 부른다.
 * 장부를 시작한 뒤 BASELINE_MS 안에 처음 본 기기는 원래 있던 기기로 보고, 알리지 않으며 firstSeen 을 비워 내보낸다.
 */
const BASELINE_MS = 86_400_000

export class DeviceBook {
  constructor(dir, { onNew } = {}) {
    this.aliasFile = join(dir, 'aliases.json')
    this.seenFile = join(dir, 'seen.json')
    this.onNew = onNew
    this.aliases = {}
    this.seen = {}
    this.oui = {}
    this.dirty = false
  }

  async load() {
    this.aliases = await readJson(this.aliasFile, {})
    this.seen = await readJson(this.seenFile, {})
    try {
      this.oui = JSON.parse(await readFile(OUI_FILE, 'utf8'))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      this.oui = {}
    }
  }

  vendor(mac) {
    const m = String(mac).toUpperCase().replace(/[^0-9A-F]/g, '')
    if (isRandomMac(m)) return null
    return this.oui[m.slice(0, 6)] ?? null
  }

  async observe(stations, nodeName) {
    const warm = Object.keys(this.seen).length > 0 && Date.now() >= this.startedAt + BASELINE_MS
    const now = new Date().toISOString()
    for (const s of stations) {
      const mac = String(s.mac).toUpperCase()
      const name = s.info?.name || s.info?.product_name || null
      const prev = this.seen[mac]
      if (!prev) {
        this.seen[mac] = { firstSeen: now, lastSeen: now, name }
        if (warm && this.onNew)
          await this.onNew({ mac, name, vendor: this.vendor(mac), random: isRandomMac(mac), ip: s.info?.ip ?? null, node: nodeName?.(s) ?? null })
      } else {
        prev.lastSeen = now
        if (name) prev.name = name
      }
    }
    this.dirty = true
  }

  async flush() {
    if (!this.dirty) return
    this.dirty = false
    await writeJson(this.seenFile, this.seen)
  }

  async setAlias(mac, alias) {
    const key = String(mac).toUpperCase()
    const v = String(alias ?? '').trim().slice(0, 40)
    if (v) this.aliases[key] = v
    else delete this.aliases[key]
    await writeJson(this.aliasFile, this.aliases)
  }

  get startedAt() {
    let min = Infinity
    for (const s of Object.values(this.seen)) min = Math.min(min, Date.parse(s.firstSeen))
    return min
  }

  snapshot() {
    const devices = {}
    const baselineUntil = this.startedAt + BASELINE_MS
    for (const [mac, s] of Object.entries(this.seen))
      devices[mac] = { ...s, firstSeen: Date.parse(s.firstSeen) < baselineUntil ? null : s.firstSeen, vendor: this.vendor(mac), random: isRandomMac(mac) }
    return { aliases: this.aliases, devices }
  }
}
