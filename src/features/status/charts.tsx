import { useState, type ReactNode } from 'react'

export interface Point {
  /** epoch seconds */
  t: number
  v: number
  color?: string
  note?: string
}

const W = 720
const H = 200
const PAD = { l: 40, r: 12, t: 12, b: 24 }

function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}

function ticks(min: number, max: number, n = 4): number[] {
  const out: number[] = []
  for (let i = 0; i <= n; i++) out.push(min + ((max - min) * i) / n)
  return out
}

function fmtTime(t: number, span: number): string {
  const d = new Date(t * 1000)
  if (span <= 2 * 86400) return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function fmtPointTime(t: number): string {
  return new Date(t * 1000).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

function Frame({
  yTicks,
  y,
  t0,
  t1,
  x,
  yFmt,
  children,
  label,
}: {
  yTicks: number[]
  y: (v: number) => number
  t0: number
  t1: number
  x: (t: number) => number
  yFmt: (v: number) => string
  children: ReactNode
  label: string
}) {
  const span = t1 - t0
  const xt = ticks(t0, t1, 5)
  return (
    <svg className="st-chart" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
      {yTicks.map((v) => (
        <g key={v}>
          <line className="st-grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">
            {yFmt(v)}
          </text>
        </g>
      ))}
      <line className="st-axis" x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} />
      {xt.map((t, i) => (
        <text key={i} x={x(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}>
          {fmtTime(t, span)}
        </text>
      ))}
      {children}
    </svg>
  )
}

/** 시간 구간마다 막대 하나. 막대를 누르면 onSelect 로 그 점을 알린다 */
export function BarChart({
  points,
  step,
  color,
  label,
  unit,
  selected,
  onSelect,
}: {
  points: Point[]
  step: number
  color: string
  label: string
  unit: string
  selected?: number
  onSelect?: (p: Point) => void
}) {
  const [hover, setHover] = useState<Point | null>(null)
  if (!points.length) return null
  const t0 = Math.min(...points.map((p) => p.t))
  const t1 = Math.max(...points.map((p) => p.t)) + step
  const max = niceMax(Math.max(...points.map((p) => p.v)))
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b)
  const bw = Math.max(1, x(t0 + step) - x(t0))
  const gap = bw > 4 ? 1 : 0
  const shown = hover ?? points.find((p) => p.t === selected) ?? null
  return (
    <div>
      <p className="st-chart-caption" aria-live="polite">
        {shown ? (
          <span>
            <strong className="num">
              {shown.v}
              {unit}
            </strong>{' '}
            · {fmtPointTime(shown.t)}
            {shown.note ? ` · ${shown.note}` : ''}
          </span>
        ) : (
          <span>{onSelect ? '막대에 올리면 값을, 누르면 그때의 자세한 내용을 봅니다.' : '막대에 올리면 값을 봅니다.'}</span>
        )}
      </p>
      <Frame yTicks={ticks(0, max)} y={y} t0={t0} t1={t1} x={x} yFmt={(v) => String(Math.round(v * 10) / 10)} label={label}>
        {points.map((p) => (
          <g key={p.t}>
            <rect
              className="st-hit"
              x={x(p.t)}
              y={PAD.t}
              width={bw}
              height={H - PAD.t - PAD.b}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={`${fmtPointTime(p.t)} ${p.v}${unit}`}
              onMouseEnter={() => setHover(p)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(p)}
              onBlur={() => setHover(null)}
              onClick={onSelect ? () => onSelect(p) : undefined}
              onKeyDown={
                onSelect
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelect(p)
                      }
                    }
                  : undefined
              }
            >
              <title>{`${fmtPointTime(p.t)} · ${p.v}${unit}`}</title>
            </rect>
            {p.t === selected && <rect className="st-sel" pointerEvents="none" x={x(p.t)} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} />}
            <rect pointerEvents="none" x={x(p.t) + gap / 2} y={y(p.v)} width={Math.max(0.5, bw - gap)} height={Math.max(0, H - PAD.b - y(p.v))} fill={p.color ?? color} />
          </g>
        ))}
      </Frame>
    </div>
  )
}

/** 시간에 따른 값 하나를 2px 선으로. 점마다 색을 주면 그 구간 선을 그 색으로 그린다 */
export function LineChart({
  points,
  color,
  label,
  unit,
  domain,
}: {
  points: Point[]
  color: string
  label: string
  unit: string
  domain: [number, number]
}) {
  const [hover, setHover] = useState<Point | null>(null)
  if (!points.length) return null
  const sorted = [...points].sort((a, b) => a.t - b.t)
  const t0 = sorted[0].t
  const t1 = Math.max(sorted[sorted.length - 1].t, t0 + 1)
  const [lo, hi] = domain
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const segs = sorted.slice(1).map((p, i) => ({ a: sorted[i], b: p }))
  return (
    <div>
      <p className="st-chart-caption" aria-live="polite">
        {hover ? (
          <span>
            <strong className="num">
              {hover.v}
              {unit}
            </strong>{' '}
            · {fmtPointTime(hover.t)}
            {hover.note ? ` · ${hover.note}` : ''}
          </span>
        ) : (
          <span>선에 올리면 그 시각의 값을 봅니다.</span>
        )}
      </p>
      <Frame yTicks={ticks(lo, hi)} y={y} t0={t0} t1={t1} x={x} yFmt={(v) => String(Math.round(v))} label={label}>
        {segs.map(({ a, b }) => (
          <line key={a.t} x1={x(a.t)} y1={y(a.v)} x2={x(b.t)} y2={y(b.v)} stroke={b.color ?? color} strokeWidth={2} />
        ))}
        {sorted.length === 1 && <circle cx={x(sorted[0].t)} cy={y(sorted[0].v)} r={4} fill={sorted[0].color ?? color} />}
        {hover && (
          <g>
            <line className="st-axis" x1={x(hover.t)} x2={x(hover.t)} y1={PAD.t} y2={H - PAD.b} />
            <circle cx={x(hover.t)} cy={y(hover.v)} r={4} fill={hover.color ?? color} stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
        <rect
          className="st-hit"
          x={PAD.l}
          y={PAD.t}
          width={W - PAD.l - PAD.r}
          height={H - PAD.t - PAD.b}
          fillOpacity={0}
          onMouseMove={(e) => {
            const r = (e.currentTarget.ownerSVGElement ?? e.currentTarget).getBoundingClientRect()
            const px = ((e.clientX - r.left) / r.width) * W
            const t = t0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0)
            let best = sorted[0]
            for (const p of sorted) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p
            setHover(best)
          }}
          onMouseLeave={() => setHover(null)}
        />
      </Frame>
    </div>
  )
}
