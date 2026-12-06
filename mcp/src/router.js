export const ERR_UNAUTHENTICATED = -31998

export class RouterError extends Error {
  constructor(code, message, data) {
    super(message || `router error ${code}`)
    this.code = code
    this.data = data
  }
}

/** 공유기 JSON-RPC(/cgi/service.cgi) 호출기. 관리자 계정으로 로그인한 세션 하나를 유지한다. */
export class RouterClient {
  constructor({ url, id, pw, timeoutMs = 20_000, loginBackoffMs = 5 * 60_000 }) {
    this.url = url.replace(/\/$/, '')
    this.id = id
    this.pw = pw
    this.timeoutMs = timeoutMs
    this.loginBackoffMs = loginBackoffMs
    this.session = null
    this.loginPromise = null
    this.lastLoginFailure = null
    this.queue = Promise.resolve()
  }

  get configured() {
    return Boolean(this.id && this.pw)
  }

  headers(session) {
    const h = {
      'content-type': 'application/json',
      origin: this.url,
      referer: `${this.url}/ui/`,
    }
    if (session) h.cookie = `efm_session_id=${session}`
    return h
  }

  /** 세션 쿠키를 지정해 한 번 호출한다. 호출은 한 번에 하나씩 차례로 나간다. 결과의 result 를 돌려주고, error 면 RouterError 를 던진다. */
  raw(method, params, session, { timeoutMs = this.timeoutMs } = {}) {
    const run = this.queue.then(() => this.send(method, params, session, timeoutMs))
    this.queue = run.catch(() => {})
    return run
  }

  async send(method, params, session, timeoutMs) {
    const body = params === undefined ? { method } : { method, params }
    const res = await fetch(`${this.url}/cgi/service.cgi`, {
      method: 'POST',
      headers: this.headers(session),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const text = await res.text()
    if (!text.trim()) throw new RouterError(0, `공유기가 빈 응답을 보냈습니다 (HTTP ${res.status})`)
    let json
    try {
      json = JSON.parse(text)
    } catch {
      throw new RouterError(0, `공유기 응답을 해석할 수 없습니다 (HTTP ${res.status})`)
    }
    if (json.error) throw new RouterError(json.error.code, json.error.message, json.error.data)
    return { result: json.result, setCookie: res.headers.getSetCookie?.() ?? [] }
  }

  /** 관리자 계정으로 새 세션을 하나 더 열어 세션 값을 돌려준다. 이 클라이언트가 쓰는 세션은 바꾸지 않는다. */
  async newSession() {
    if (!this.configured) throw new RouterError(0, '서버에 공유기 관리자 계정이 설정되지 않았습니다 (ROUTER_ID / ROUTER_PW)')
    const { result, setCookie } = await this.raw('session/login', { id: this.id, pw: this.pw })
    const fromCookie = setCookie.map((c) => /(?:^|;\s*)efm_session_id=([^;\s]+)/.exec(c)?.[1]).find(Boolean)
    const fromResult = typeof result === 'object' && result ? result.session ?? result.efm_session_id : undefined
    const session = fromCookie ?? fromResult
    if (!session) throw new RouterError(0, '공유기 로그인 응답에 세션이 없습니다')
    return session
  }

  async login() {
    if (!this.configured) throw new RouterError(0, '서버에 공유기 관리자 계정이 설정되지 않았습니다 (ROUTER_ID / ROUTER_PW)')
    if (this.lastLoginFailure && Date.now() - this.lastLoginFailure.at < this.loginBackoffMs)
      throw new RouterError(0, `공유기 로그인이 최근 실패해 잠시 멈춤: ${this.lastLoginFailure.message}`)
    this.loginPromise ??= (async () => {
      try {
        const { result, setCookie } = await this.raw('session/login', { id: this.id, pw: this.pw })
        const fromCookie = setCookie.map((c) => /(?:^|;\s*)efm_session_id=([^;\s]+)/.exec(c)?.[1]).find(Boolean)
        const fromResult = typeof result === 'object' && result ? result.session ?? result.efm_session_id : undefined
        const session = fromCookie ?? fromResult
        if (!session) throw new RouterError(0, '공유기 로그인 응답에 세션이 없습니다')
        this.session = session
        this.lastLoginFailure = null
        return session
      } catch (e) {
        this.lastLoginFailure = { at: Date.now(), message: e.message }
        throw e
      } finally {
        this.loginPromise = null
      }
    })()
    return this.loginPromise
  }

  /** 관리자 세션으로 호출한다. 세션이 만료되면 한 번 다시 로그인한다. */
  async call(method, params, opts) {
    if (!this.session) await this.login()
    try {
      return (await this.raw(method, params, this.session, opts)).result
    } catch (e) {
      if (!(e instanceof RouterError) || e.code !== ERR_UNAUTHENTICATED) throw e
      this.session = null
      await this.login()
      return (await this.raw(method, params, this.session, opts)).result
    }
  }

  /** 브라우저 세션 쿠키가 관리자 로그인 상태인지 확인한다. */
  async isAdminSession(session) {
    if (!session) return false
    try {
      const { result } = await this.raw('session/info', undefined, session)
      return result?.level === 'auth'
    } catch {
      return false
    }
  }
}
