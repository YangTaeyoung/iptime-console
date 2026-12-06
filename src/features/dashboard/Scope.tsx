import { useEffect, useRef, useState } from 'react'
import { formatBps, splitBps } from '../../lib/format'
import type { Sample, Series, SeriesKey } from './useThroughput'

export interface Channel {
  key: SeriesKey
  name: string
  trace: string
}

const FLOOR = 10_000
const CEIL = 1_000_000_000
const SPAN = Math.log10(CEIL / FLOOR)
const W = 1000
const H = 260
const DIVS = 6

/** 0..1 로그 눈금 (10 kbps → 0, 1 Gbps → 1) */
export function scopeY(bps: number): number {
  if (bps <= FLOOR) return 0
  return Math.min(1, Math.log10(bps / FLOOR) / SPAN)
}

const ago = (ms: number) => {
  const sec = Math.round(ms / 1000)
  return sec >= 60 && sec % 60 === 0 ? `-${sec / 60}분` : sec >= 60 ? `-${Math.floor(sec / 60)}분 ${sec % 60}초` : `-${sec}초`
}

const GRID = [
  { v: 100_000, label: '100K' },
  { v: 1_000_000, label: '1M' },
  { v: 10_000_000, label: '10M' },
  { v: 100_000_000, label: '100M' },
  { v: 1_000_000_000, label: '1G' },
]

function valueAt(samples: Sample[], t: number): number | undefined {
  for (let i = samples.length - 1; i >= 0; i--) if (samples[i].from <= t && t <= samples[i].to) return samples[i].v
  return undefined
}

function tracePath(samples: Sample[], x: (t: number) => number, start: number) {
  let d = ''
  for (const s of samples) {
    if (s.to < start) continue
    const px = x(s.to)
    const py = H - scopeY(s.v) * H
    d += d ? ` L${px.toFixed(1)},${py.toFixed(1)}` : `M${Math.max(0, x(s.from)).toFixed(1)},${py.toFixed(1)} L${px.toFixed(1)},${py.toFixed(1)}`
  }
  return d
}

/**
 * 최근 windowMs 동안의 처리량을 오실로스코프처럼 그린다. 세로축은 로그 눈금(10 kbps – 1 Gbps),
 * 가로축은 6칸. 채널 버튼으로 트레이스를 켜고 끄며, 화면 위에 마우스를 올리면 그 시점 값을 읽는다.
 */
export function Scope({ series, channels, windowMs }: { series: Series; channels: Channel[]; windowMs: number }) {
  const WINDOW_MS = windowMs
  const [now, setNow] = useState(() => Date.now())
  const [off, setOff] = useState<Set<SeriesKey>>(() => new Set())
  const [cursor, setCursor] = useState<number | null>(null)
  const plot = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const start = now - WINDOW_MS
  const x = (t: number) => ((t - start) / WINDOW_MS) * W
  const cursorT = cursor == null ? null : start + cursor * WINDOW_MS

  const paths = channels.map((c) => ({ c, d: tracePath(series[c.key], x, start) }))
  const wanFill = paths.find((p) => p.c.key === 'wanDown')

  return (
    <div className="scope">
      <ul className="scope-channels" aria-label="채널">
        {channels.map((c) => {
          const s = series[c.key]
          const cur = cursorT != null ? valueAt(s, cursorT) : s.at(-1)?.v
          const { value, unit } = cur === undefined ? { value: '—', unit: '' } : splitBps(cur)
          const isOff = off.has(c.key)
          return (
            <li key={c.key}>
              <button
                type="button"
                className={`scope-ch ${isOff ? 'is-off' : ''}`}
                style={{ ['--trace' as string]: c.trace }}
                aria-pressed={!isOff}
                aria-label={`${c.name} 트레이스 ${isOff ? '켜기' : '끄기'}`}
                onClick={() =>
                  setOff((o) => {
                    const n = new Set(o)
                    if (n.has(c.key)) n.delete(c.key)
                    else n.add(c.key)
                    return n
                  })
                }
              >
                <span className="scope-ch-name">
                  <i aria-hidden />
                  {c.name}
                </span>
                <span className="scope-ch-value">
                  {value}
                  <small>{unit}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="scope-screen">
        <div className="scope-yaxis" aria-hidden>
          {GRID.slice()
            .reverse()
            .map((g) => (
              <span key={g.v} style={{ top: `${(1 - scopeY(g.v)) * 100}%` }}>
                {g.label}
              </span>
            ))}
        </div>
        <svg
          ref={plot}
          className="scope-plot"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`최근 ${ago(WINDOW_MS).slice(1)} 처리량. ${channels
            .map((c) => `${c.name} ${formatBps(series[c.key].at(-1)?.v)}`)
            .join(', ')}`}
          onMouseMove={(e) => {
            const r = plot.current!.getBoundingClientRect()
            setCursor(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)))
          }}
          onMouseLeave={() => setCursor(null)}
        >
          <defs>
            <linearGradient id="scope-wan-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--trace-wan)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--trace-wan)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {Array.from({ length: DIVS - 1 }, (_, i) => (
            <line key={i} className="scope-grid" x1={((i + 1) * W) / DIVS} x2={((i + 1) * W) / DIVS} y1={0} y2={H} />
          ))}
          {GRID.map((g) => (
            <line key={g.v} className="scope-grid" x1={0} x2={W} y1={H - scopeY(g.v) * H} y2={H - scopeY(g.v) * H} />
          ))}
          {wanFill?.d && !off.has('wanDown') && (
            <path d={`${wanFill.d} L${x(series.wanDown.at(-1)?.to ?? now)},${H} L${Math.max(0, x(series.wanDown.find((s) => s.to >= start)?.from ?? now))},${H} Z`} fill="url(#scope-wan-fill)" />
          )}
          {paths.map(({ c, d }) =>
            d && !off.has(c.key) ? <path key={c.key} d={d} className="scope-trace" style={{ stroke: c.trace }} /> : null,
          )}
          {cursor != null && <line className="scope-cursor" x1={cursor * W} x2={cursor * W} y1={0} y2={H} />}
        </svg>
        <div className="scope-xaxis" aria-hidden>
          {Array.from({ length: DIVS + 1 }, (_, i) => (
            <span key={i} style={{ left: `${(i / DIVS) * 100}%` }}>
              {i === DIVS ? '지금' : ago(WINDOW_MS * (1 - i / DIVS))}
            </span>
          ))}
        </div>
        {cursorT != null && (
          <span className="scope-cursor-label" style={{ left: `calc(var(--plot-l) + (100% - var(--plot-l) - var(--plot-r)) * ${cursor})` }}>
            {ago(now - cursorT).slice(1)} 전
          </span>
        )}
      </div>
    </div>
  )
}
