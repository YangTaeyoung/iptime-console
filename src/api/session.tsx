import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ERR_UNAUTHENTICATED, RpcError, onUnauthenticated, rpc } from './rpc'

export interface SessionInfo {
  type: string
  ip: string
  location: string
  mac: string
  timeout: number
  level: string
}

type State = { status: 'checking' } | { status: 'anonymous'; reason?: 'expired' | 'logout' | 'unreachable' } | { status: 'authed'; info: SessionInfo }

interface SessionCtx {
  state: State
  login: (id: string, pw: string, captcha?: string, auto?: boolean) => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<SessionCtx | null>(null)

const KEEPALIVE_MS = 90_000

/** 이 브라우저가 자동 로그인으로 등록돼 있으면 서버가 공유기 세션 쿠키를 새로 심는다. */
async function tryAutoLogin(): Promise<boolean> {
  try {
    const res = await fetch('/mcp-admin/autologin/session', { method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(15_000) })
    return res.ok
  } catch {
    return false
  }
}

export function deviceLabel() {
  const ua = navigator.userAgent
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '기기'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '브라우저'
  return `${os} · ${browser}`
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [state, setState] = useState<State>({ status: 'checking' })
  const stateRef = useRef(state)
  stateRef.current = state

  const sessionInfo = useCallback(async () => {
    try {
      return await rpc<SessionInfo>('session/info', undefined, AbortSignal.timeout(10_000))
    } catch (e) {
      if (e instanceof RpcError && e.code === ERR_UNAUTHENTICATED) return null
      throw e
    }
  }, [])

  /** 세션을 확인하고, 없으면 자동 로그인을 한 번 시도한다. */
  const restore = useCallback(
    async (reason?: 'expired') => {
      try {
        let info = await sessionInfo()
        if (!info && (await tryAutoLogin())) info = await sessionInfo()
        if (info) {
          setState({ status: 'authed', info })
          if (reason) qc.invalidateQueries()
        } else setState({ status: 'anonymous', reason })
      } catch {
        setState({ status: 'anonymous', reason: 'unreachable' })
      }
    },
    [sessionInfo, qc],
  )

  const refresh = useCallback(() => restore(), [restore])

  useEffect(() => {
    refresh()
    let restoring = false
    return onUnauthenticated(() => {
      if (restoring) return
      if (stateRef.current.status !== 'authed') return
      restoring = true
      qc.cancelQueries()
      restore('expired').finally(() => (restoring = false))
    })
  }, [refresh, restore, qc])

  useEffect(() => {
    if (state.status !== 'authed') return
    const tick = () => {
      if (document.visibilityState === 'visible') rpc('session/update').catch(() => {})
    }
    const id = window.setInterval(tick, KEEPALIVE_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [state.status])

  const login = useCallback(
    async (id: string, pw: string, captcha?: string, auto?: boolean) => {
      const params: Record<string, string> = { id, pw }
      if (captcha) params.captcha = captcha
      await rpc('session/login', params)
      if (auto) {
        await fetch('/mcp-admin/autologin', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ device: deviceLabel() }),
        }).catch(() => {})
      }
      qc.clear()
      await refresh()
    },
    [qc, refresh],
  )

  const logout = useCallback(async () => {
    await fetch('/mcp-admin/autologin', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {})
    await rpc('session/logout').catch(() => {})
    qc.clear()
    setState({ status: 'anonymous', reason: 'logout' })
  }, [qc])

  return <Ctx.Provider value={{ state, login, logout }}>{children}</Ctx.Provider>
}

export function useSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('SessionProvider 밖에서 useSession 을 호출했습니다')
  return c
}
