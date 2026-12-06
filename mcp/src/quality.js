import { connect } from 'node:net'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './store.js'
import { dayOf } from './usage.js'

const TZ = 'Asia/Seoul'
const minuteFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const minuteOf = (t) => minuteFmt.format(t)

function tcpPing(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = performance.now()
    const s = connect({ host, port })
    const done = (ms) => {
      s.destroy()
      resolve(ms)
    }
    s.setTimeout(timeoutMs, () => done(null))
    s.once('connect', () => done(performance.now() - t0))
    s.once('error', () => done(null))
  })
}

/**
 * 바깥 인터넷까지의 응답 시간을 TCP 연결 시간으로 잰다. 대상 중 하나라도 붙으면 성공이고, 그중 빠른 값을 쓴다.
 * 분 단위로 [시도, 실패, 응답 합(ms), 최대(ms)] 를 날짜 파일에 쌓고, 연속 failStreak 번 실패하면 끊김으로 본다.
 */
export class QualityProbe {
  constructor(dir, events, { intervalMs = 15_000, timeoutMs = 3_000, failStreak = 3, targets = [['1.1.1.1', 443], ['8.8.8.8', 443]] } = {}) {
    this.dir = dir
    this.events = events
    this.intervalMs = intervalMs
    this.timeoutMs = timeoutMs
    this.failStreak = failStreak
    this.targets = targets
    this.day = null
    this.fails = 0
    this.downSince = null
    this.last = null
  }

  file(date) {
    return join(this.dir, `${date}.json`)
  }

  async probe() {
    const results = await Promise.all(this.targets.map(([h, p]) => tcpPing(h, p, this.timeoutMs)))
    const ok = results.filter((v) => v != null)
    const ms = ok.length ? Math.min(...ok) : null
    const now = new Date()
    const date = dayOf(now)
    if (this.day?.date !== date) this.day = await readJson(this.file(date), { date, minutes: {} })
    const m = minuteOf(now)
    const b = (this.day.minutes[m] ??= [0, 0, 0, 0])
    b[0]++
    if (ms == null) b[1]++
    else {
      b[2] += Math.round(ms)
      b[3] = Math.max(b[3], Math.round(ms))
    }
    await writeJson(this.file(date), this.day)
    this.last = { at: now.toISOString(), ms: ms == null ? null : Math.round(ms) }

    if (ms == null) {
      this.fails++
      if (this.fails === this.failStreak) {
        this.downSince = new Date(now.getTime() - (this.failStreak - 1) * this.intervalMs)
        await this.events.add({ type: 'internet_down' })
      }
    } else {
      if (this.downSince) {
        await this.events.add({ type: 'internet_up', seconds: Math.round((now - this.downSince) / 1000) })
        this.downSince = null
      }
      this.fails = 0
    }
  }

  isDown() {
    return !!this.downSince
  }

  start() {
    const tick = () => this.probe().catch(() => {})
    tick()
    setInterval(tick, this.intervalMs).unref()
  }

  async dayDetail(date) {
    return readJson(this.file(date), { date, minutes: {} })
  }

  /** from~to 날짜별 요약: 가용률, 평균·최대 응답, 끊긴 분 수 */
  async summary(from, to) {
    const files = (await readdir(this.dir).catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
    const days = []
    for (const f of files) {
      const date = f.slice(0, 10)
      if (date < from || date > to) continue
      const d = await readJson(join(this.dir, f), { minutes: {} })
      let sent = 0
      let failed = 0
      let sum = 0
      let max = 0
      let badMinutes = 0
      for (const [s, fl, sm, mx] of Object.values(d.minutes)) {
        sent += s
        failed += fl
        sum += sm
        max = Math.max(max, mx)
        if (fl > 0 && fl === s) badMinutes++
      }
      days.push({ date, sent, failed, avgMs: sent > failed ? Math.round(sum / (sent - failed)) : null, maxMs: max, badMinutes, minutesRecorded: Object.keys(d.minutes).length })
    }
    return { from, to, days, since: files[0]?.slice(0, 10) ?? null, last: this.last, down: !!this.downSince }
  }
}
