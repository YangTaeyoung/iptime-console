const ALLOWED = new Set([
  'history/station/count/max',
  'history/station/count/chart',
  'history/station/count/stalist',
  'history/station/rssi/min',
  'history/station/rssi/chart',
  'history/station/disconnection/count/max',
  'history/station/disconnection/count/chart',
  'history/station/connection/state',
])

/**
 * 공유기 연결 이력 조회를 대신 보낸다. 같은 조회는 cacheMs 동안 저장한 결과를 돌려주고,
 * 진행 중인 같은 조회에는 합류한다. 조회가 실패하면 pauseMs 동안 모든 이력 조회를 보내지 않는다.
 */
export class HistoryGateway {
  constructor(router, { cacheMs = 10 * 60_000, pauseMs = 10 * 60_000, timeoutMs = 75_000 } = {}) {
    this.router = router
    this.cacheMs = cacheMs
    this.pauseMs = pauseMs
    this.timeoutMs = timeoutMs
    this.cache = new Map()
    this.inflight = new Map()
    this.pausedUntil = 0
    this.lastError = null
  }

  static allowed(method) {
    return ALLOWED.has(method)
  }

  /** 멈춘 상태면 { paused: true, retryAt, reason } 를 돌려준다. */
  async query(method, params) {
    const key = `${method} ${JSON.stringify(params ?? null)}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < this.cacheMs) return { result: hit.result, at: hit.at }
    if (Date.now() < this.pausedUntil) return { paused: true, retryAt: this.pausedUntil, reason: this.lastError }
    let p = this.inflight.get(key)
    if (!p) {
      p = this.router
        .call(method, params, { timeoutMs: this.timeoutMs })
        .then((result) => {
          const at = Date.now()
          this.cache.set(key, { result, at })
          if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value)
          return { result, at }
        })
        .catch((e) => {
          if (e?.code === -31997 || e?.code === -32602) throw e
          this.pausedUntil = Date.now() + this.pauseMs
          this.lastError = e?.name === 'TimeoutError' ? '공유기가 제한 시간 안에 이력을 계산하지 못했습니다' : e?.message ?? String(e)
          return { paused: true, retryAt: this.pausedUntil, reason: this.lastError }
        })
        .finally(() => this.inflight.delete(key))
      this.inflight.set(key, p)
    }
    return p
  }
}
