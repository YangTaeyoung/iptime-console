import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const TZ = 'Asia/Seoul'
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' })

export const dayOf = (t) => dayFmt.format(t)
const hourOf = (t) => Number(hourFmt.format(t))

function stationCounters(s) {
  const w = s.connection?.wireless
  const d = s.connection?.wired
  return {
    down: Number(w?.down_bytes ?? d?.down_bytes ?? 0),
    up: Number(w?.up_bytes ?? d?.up_bytes ?? 0),
    session: Number(w?.duration ?? -1),
  }
}

/** 실제로 나올 수 있는 최대 속도(bps). 인터넷·LAN·메시 유선 구간이 모두 1Gbps 라 무선 기기에도 같은 값을 쓴다. */
const MAX_BPS = 1.1e9

/**
 * 누적 카운터 두 값의 차이. 값이 줄었으면 초기화된 것으로 보고 현재 값을 쓴다.
 * 공유기는 가끔 한 기기의 카운터를 한 번만 수백 GB 높게 돌려주고 다음에 원래 값으로 되돌린다.
 * 이때 오를 때는 차이가, 내릴 때는 누적값 전체가 더해지므로, 경과 시간에 나올 수 없는 양은 버린다.
 */
export function delta(cur, prev, reset, maxBytes) {
  const d = reset || cur < prev ? cur : cur - prev
  return d <= maxBytes ? d : 0
}

/** 측정 시각과 카운터 갱신 시각이 어긋날 수 있어 30초를 더 준다. */
const maxBytes = (elapsedMs) => (MAX_BPS / 8) * (elapsedMs / 1000 + 30)

const emptyDay = (date) => ({
  date,
  wan: { down: 0, up: 0 },
  hours: Array.from({ length: 24 }, () => ({ down: 0, up: 0 })),
  devices: {},
})

/**
 * 공유기의 누적 바이트 카운터를 주기적으로 읽어 차이를 날짜(KST)별·시간별·기기별로 쌓는다.
 * 하루치 파일 하나: {date, wan:{down,up}, hours:[{down,up}×24], devices:{mac:{name,node,down,up,hours:[...]}}}
 */
export class UsageRecorder {
  constructor(router, dir, { intervalMs = 60_000, keepDays = 400, onStations } = {}) {
    this.onStations = onStations
    this.router = router
    this.dir = dir
    this.intervalMs = intervalMs
    this.keepDays = keepDays
    this.prevStations = new Map()
    this.prevWan = null
    this.days = new Map()
    this.lastError = null
    this.lastSampleAt = null
  }

  file(date) {
    return join(this.dir, `${date}.json`)
  }

  async load(date) {
    if (this.days.has(date)) return this.days.get(date)
    let day
    try {
      day = JSON.parse(await readFile(this.file(date), 'utf8'))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      day = emptyDay(date)
    }
    this.days.set(date, day)
    return day
  }

  async save(day) {
    await mkdir(this.dir, { recursive: true })
    const tmp = `${this.file(day.date)}.tmp`
    await writeFile(tmp, JSON.stringify(day))
    await rename(tmp, this.file(day.date))
  }

  async sample() {
    const [stations, ports, mesh] = await Promise.all([
      this.router.call('network/interface/lan/stations'),
      this.router.call('port/stat/get'),
      this.router.call('easymesh/show/agent').catch(() => null),
    ])
    const now = new Date()
    const at = now.getTime()
    const day = await this.load(dayOf(now))
    const h = hourOf(now)
    const nodeName = new Map(
      [...(mesh?.controller ?? []), ...(mesh?.agent ?? [])].map((a) => [String(a.mac).toUpperCase(), a.nickname || a.product_name]),
    )

    const wan = ports.find((p) => p.type === 'wan')
    if (wan) {
      const cur = { down: Number(wan.rx.byte), up: Number(wan.tx.byte), at }
      if (this.prevWan) {
        const max = maxBytes(at - this.prevWan.at)
        const dd = delta(cur.down, this.prevWan.down, false, max)
        const du = delta(cur.up, this.prevWan.up, false, max)
        day.wan.down += dd
        day.wan.up += du
        day.hours[h].down += dd
        day.hours[h].up += du
      }
      this.prevWan = cur
    }

    const seen = new Set()
    for (const s of stations) {
      const mac = String(s.mac).toUpperCase()
      seen.add(mac)
      const cur = { ...stationCounters(s), at }
      const prev = this.prevStations.get(mac)
      this.prevStations.set(mac, cur)
      if (!prev) continue
      const reset = cur.session >= 0 && prev.session >= 0 && cur.session < prev.session
      const max = maxBytes(at - prev.at)
      const dd = delta(cur.down, prev.down, reset, max)
      const du = delta(cur.up, prev.up, reset, max)
      if (!dd && !du) continue
      const dev = (day.devices[mac] ??= { name: null, node: null, down: 0, up: 0, hours: Array.from({ length: 24 }, () => [0, 0]) })
      dev.name = s.info?.name || s.info?.product_name || dev.name
      dev.node = nodeName.get(String(s.connection?.upstream_mac ?? '').toUpperCase()) ?? dev.node
      dev.down += dd
      dev.up += du
      dev.hours[h][0] += dd
      dev.hours[h][1] += du
    }
    for (const mac of this.prevStations.keys()) if (!seen.has(mac)) this.prevStations.delete(mac)
    if (this.onStations) await this.onStations(stations, (s) => nodeName.get(String(s.connection?.upstream_mac ?? '').toUpperCase()) ?? null)

    await this.save(day)
    for (const d of this.days.keys()) if (d !== day.date) this.days.delete(d)
    this.lastSampleAt = now.toISOString()
    this.lastError = null
  }

  async prune() {
    const files = await readdir(this.dir).catch(() => [])
    const cutoff = dayOf(new Date(Date.now() - this.keepDays * 86_400_000))
    for (const f of files) if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < cutoff) await unlink(join(this.dir, f))
  }

  start() {
    const tick = async () => {
      try {
        await this.sample()
      } catch (e) {
        this.lastError = e.message
      }
    }
    tick()
    setInterval(tick, this.intervalMs).unref()
    setInterval(() => this.prune().catch(() => {}), 6 * 3_600_000).unref()
  }

  /** from~to(YYYY-MM-DD, 포함) 사이의 일별 합계와 기기별 합계 */
  async range(from, to) {
    const files = (await readdir(this.dir).catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
    const days = []
    const devices = new Map()
    for (const f of files) {
      const date = f.slice(0, 10)
      if (date < from || date > to) continue
      const day = this.days.get(date) ?? JSON.parse(await readFile(join(this.dir, f), 'utf8'))
      let devDown = 0
      let devUp = 0
      for (const [mac, d] of Object.entries(day.devices)) {
        devDown += d.down
        devUp += d.up
        const acc = devices.get(mac) ?? { mac, name: d.name, node: d.node, down: 0, up: 0, days: {} }
        acc.name = d.name ?? acc.name
        acc.node = d.node ?? acc.node
        acc.down += d.down
        acc.up += d.up
        acc.days[date] = [d.down, d.up]
        if (from === to) acc.hours = d.hours
        devices.set(mac, acc)
      }
      days.push({ date, wanDown: day.wan.down, wanUp: day.wan.up, lanDown: devDown, lanUp: devUp, hours: day.hours })
    }
    return {
      from,
      to,
      days,
      devices: [...devices.values()].sort((a, b) => b.down + b.up - (a.down + a.up)),
      collecting: { since: files[0]?.slice(0, 10) ?? null, lastSampleAt: this.lastSampleAt, lastError: this.lastError },
    }
  }
}
