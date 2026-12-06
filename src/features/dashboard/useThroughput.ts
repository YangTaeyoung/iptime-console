import { useEffect, useRef, useState } from 'react'
import { rpc } from '../../api/rpc'
import type { PortStat, Station } from '../../api/types'
import { bandOf } from '../../lib/format'

export const WINDOW_MS = 120_000
export const KEEP_MS = 600_000

export type SeriesKey = 'wanDown' | 'wanUp' | 'wired' | '5g' | '2g' | '6g'

export interface Sample {
  /** 구간 시작·끝 (epoch ms) */
  from: number
  to: number
  /** bits per second */
  v: number
}

export type Series = Record<SeriesKey, Sample[]>

const empty = (): Series => ({ wanDown: [], wanUp: [], wired: [], '5g': [], '2g': [], '6g': [] })

function push(arr: Sample[], s: Sample) {
  const cutoff = s.to - KEEP_MS - 10_000
  const next = arr.filter((x) => x.to >= cutoff)
  next.push(s)
  return next
}

interface PortSample {
  t: number
  rx: number
  tx: number
}

interface StaSample {
  t: number
  bytes: Map<string, { band: string; total: number }>
}

interface LiveResponse {
  available: boolean
  now: number
  series: Series
  stations: Station[] | null
  portStats: PortStat[] | null
}

function merge(cur: Series, add: Series): Series {
  const out = { ...cur }
  for (const k of Object.keys(out) as SeriesKey[]) {
    const last = out[k].at(-1)?.to ?? 0
    const fresh = (add[k] ?? []).filter((s) => s.to > last)
    if (!fresh.length) continue
    const cutoff = fresh[fresh.length - 1].to - KEEP_MS - 10_000
    out[k] = [...out[k], ...fresh].filter((s) => s.to >= cutoff)
  }
  return out
}

/**
 * 처리량 기록을 MCP 서버(/mcp-admin/live)에서 2초마다 받아온다. 서버는 화면을 열기 전부터 재고 있어
 * 최근 10분이 바로 채워진다. 서버를 쓸 수 없으면 브라우저가 직접 공유기 카운터를 폴링한다:
 * 포트 누적 바이트(3초)와 기기별 누적 바이트(6초)를 초당 비트 수로 바꾸고,
 * 기기가 사라지거나 카운터가 줄어든 구간은 0으로 본다.
 */
export function useThroughput(enabled = true) {
  const [series, setSeries] = useState<Series>(empty)
  const [stations, setStations] = useState<Station[] | undefined>()
  const [stationsError, setStationsError] = useState<unknown>(null)
  const [portStats, setPortStats] = useState<PortStat[] | undefined>()
  const [mode, setMode] = useState<'pending' | 'server' | 'direct'>('pending')
  const lastPort = useRef<PortSample | null>(null)
  const lastSta = useRef<StaSample | null>(null)

  useEffect(() => {
    if (!enabled || mode === 'direct') return
    let alive = true
    let timer = 0
    let since = 0
    let failures = 0
    const poll = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const res = await fetch(`/mcp-admin/live?since=${since}`, { credentials: 'same-origin' })
          if (!res.ok) throw new Error(String(res.status))
          const body = (await res.json()) as LiveResponse
          if (!alive) return
          if (!body.available) {
            setMode('direct')
            return
          }
          failures = 0
          setMode('server')
          setSeries((s) => merge(s, body.series))
          for (const arr of Object.values(body.series)) {
            const t = arr.at(-1)?.to
            if (t && t > since) since = t - 1
          }
          if (body.stations) {
            setStations(body.stations)
            setStationsError(null)
          }
          if (body.portStats) setPortStats(body.portStats)
        } catch (e) {
          if (!alive) return
          failures++
          if (mode === 'pending' || failures >= 3) {
            setStationsError(e)
            setMode('direct')
            return
          }
        }
      }
      if (alive) timer = window.setTimeout(poll, 2000)
    }
    poll()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [enabled, mode])

  useEffect(() => {
    if (!enabled || mode !== 'direct') return
    let alive = true
    let portTimer = 0
    let staTimer = 0

    const pollPorts = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const stats = await rpc<PortStat[]>('port/stat/get')
          if (!alive) return
          setPortStats(stats)
          const wan = stats.find((s) => s.type === 'wan')
          const now = Date.now()
          if (wan) {
            const prev = lastPort.current
            if (prev) {
              const dt = (now - prev.t) / 1000
              const down = (Math.max(0, wan.rx.byte - prev.rx) * 8) / dt
              const up = (Math.max(0, wan.tx.byte - prev.tx) * 8) / dt
              setSeries((s) => ({
                ...s,
                wanDown: push(s.wanDown, { from: prev.t, to: now, v: down }),
                wanUp: push(s.wanUp, { from: prev.t, to: now, v: up }),
              }))
            }
            lastPort.current = { t: now, rx: wan.rx.byte, tx: wan.tx.byte }
          }
        } catch {
          lastPort.current = null
        }
      } else {
        lastPort.current = null
      }
      if (alive) portTimer = window.setTimeout(pollPorts, 3000)
    }

    const pollStations = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const list = await rpc<Station[]>('network/interface/lan/stations')
          if (!alive) return
          setStations(list)
          setStationsError(null)
          const now = Date.now()
          const bytes = new Map<string, { band: string; total: number }>()
          for (const st of list) {
            const c = st.connection
            if (c.type === 'wireless' && c.wireless) {
              bytes.set(st.mac, { band: bandOf(c.wireless.bss) ?? '5g', total: c.wireless.down_bytes + c.wireless.up_bytes })
            } else if (c.type === 'wired' && c.wired) {
              bytes.set(st.mac, { band: 'wired', total: c.wired.down_bytes + c.wired.up_bytes })
            }
          }
          const prev = lastSta.current
          if (prev) {
            const dt = (now - prev.t) / 1000
            const acc: Record<string, number> = { wired: 0, '5g': 0, '2g': 0, '6g': 0 }
            for (const [mac, cur] of bytes) {
              const p = prev.bytes.get(mac)
              if (!p || p.band !== cur.band) continue
              const d = cur.total - p.total
              if (d > 0) acc[cur.band] = (acc[cur.band] ?? 0) + (d * 8) / dt
            }
            const span = { from: prev.t, to: now }
            setSeries((s) => ({
              ...s,
              wired: push(s.wired, { ...span, v: acc.wired }),
              '5g': push(s['5g'], { ...span, v: acc['5g'] }),
              '2g': push(s['2g'], { ...span, v: acc['2g'] }),
              '6g': push(s['6g'], { ...span, v: acc['6g'] }),
            }))
          }
          lastSta.current = { t: now, bytes }
        } catch (e) {
          setStationsError(e)
          lastSta.current = null
        }
      } else {
        lastSta.current = null
      }
      if (alive) staTimer = window.setTimeout(pollStations, 6000)
    }

    pollPorts()
    pollStations()
    return () => {
      alive = false
      window.clearTimeout(portTimer)
      window.clearTimeout(staTimer)
    }
  }, [enabled, mode])

  return { series, stations, stationsError: mode === 'direct' ? stationsError : null, portStats }
}
