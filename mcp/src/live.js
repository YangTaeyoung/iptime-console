const KEYS = ['wanDown', 'wanUp', 'wired', '5g', '2g', '6g']

/**
 * 대시보드 파형용 처리량 기록. 서버가 공유기 카운터를 계속 읽어 최근 windowMs 만큼의
 * 구간별 bps 를 들고 있다가, 화면을 연 사람에게 바로 내려준다.
 * 최근 activeMs 안에 조회가 있었으면 빠른 주기로, 아니면 느린 주기로 읽는다.
 */
export class LiveSampler {
  constructor(router, { windowMs = 600_000, activeMs = 30_000, fast = { port: 3000, sta: 6000 }, slow = { port: 15_000, sta: 30_000 } } = {}) {
    this.router = router
    this.windowMs = windowMs
    this.activeMs = activeMs
    this.fast = fast
    this.slow = slow
    this.series = Object.fromEntries(KEYS.map((k) => [k, []]))
    this.stations = null
    this.portStats = null
    this.lastPort = null
    this.lastSta = null
    this.watchedAt = 0
  }

  get active() {
    return Date.now() - this.watchedAt < this.activeMs
  }

  push(key, s) {
    const arr = this.series[key]
    arr.push(s)
    const cutoff = s.to - this.windowMs
    while (arr.length && arr[0].to < cutoff) arr.shift()
  }

  async samplePorts() {
    const stats = await this.router.call('port/stat/get')
    const now = Date.now()
    this.portStats = stats
    const wan = stats.find((p) => p.type === 'wan')
    if (!wan) return
    const cur = { t: now, rx: Number(wan.rx.byte), tx: Number(wan.tx.byte) }
    const prev = this.lastPort
    if (prev) {
      const dt = (now - prev.t) / 1000
      this.push('wanDown', { from: prev.t, to: now, v: (Math.max(0, cur.rx - prev.rx) * 8) / dt })
      this.push('wanUp', { from: prev.t, to: now, v: (Math.max(0, cur.tx - prev.tx) * 8) / dt })
    }
    this.lastPort = cur
  }

  /** 카운터가 하나도 안 움직였으면 30초까지는 구간을 끊지 않고 다음 측정에 합친다. */
  async sampleStations() {
    const list = await this.router.call('network/interface/lan/stations')
    const now = Date.now()
    this.stations = list
    const bytes = new Map()
    for (const st of list) {
      const c = st.connection ?? {}
      if (c.type === 'wireless' && c.wireless) bytes.set(st.mac, { band: String(c.wireless.bss ?? '5g').split('.')[0], total: c.wireless.down_bytes + c.wireless.up_bytes })
      else if (c.type === 'wired' && c.wired) bytes.set(st.mac, { band: 'wired', total: c.wired.down_bytes + c.wired.up_bytes })
    }
    const prev = this.lastSta
    if (prev) {
      const dt = (now - prev.t) / 1000
      const acc = { wired: 0, '5g': 0, '2g': 0, '6g': 0 }
      for (const [mac, cur] of bytes) {
        const p = prev.bytes.get(mac)
        if (!p || p.band !== cur.band) continue
        const d = cur.total - p.total
        if (d > 0 && cur.band in acc) acc[cur.band] += (d * 8) / dt
      }
      const moved = Object.values(acc).some((v) => v > 0)
      if (!moved && now - prev.t < 30_000) return
      for (const k of Object.keys(acc)) this.push(k, { from: prev.t, to: now, v: acc[k] })
    }
    this.lastSta = { t: now, bytes }
  }

  start() {
    const loop = (fn, key) => {
      const run = async () => {
        try {
          await fn()
        } catch {
          if (key === 'port') this.lastPort = null
          else this.lastSta = null
        }
        setTimeout(run, this.active ? this.fast[key] : this.slow[key]).unref()
      }
      run()
    }
    loop(() => this.samplePorts(), 'port')
    loop(() => this.sampleStations(), 'sta')
  }

  /** since(epoch ms) 이후 구간만. 조회 자체가 빠른 주기로 바꾸는 신호다. */
  snapshot(since = 0) {
    this.watchedAt = Date.now()
    const series = Object.fromEntries(KEYS.map((k) => [k, this.series[k].filter((s) => s.to > since)]))
    return { now: Date.now(), series, stations: this.stations, portStats: this.portStats }
  }
}
