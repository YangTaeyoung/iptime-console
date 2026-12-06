import { useState } from 'react'
import { formatBytes } from '../../lib/format'

export interface Bar {
  key: string
  label: string
  tick?: string
  down: number
  up: number
  missing?: boolean
}

function niceMax(v: number) {
  if (v <= 0) return 1024 ** 2
  const unit = 1024 ** Math.floor(Math.log(v) / Math.log(1024))
  const x = v / unit
  const step = [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => s >= x) ?? 1024
  return step * unit
}

/** 다운로드·업로드를 쌓은 세로 막대. 마우스를 올리면 그 막대의 값을 띄운다. */
export function UsageBars({
  bars,
  selected,
  onSelect,
  compact,
}: {
  bars: Bar[]
  selected?: string
  onSelect?: (key: string) => void
  compact?: boolean
}) {
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(...bars.map((b) => b.down + b.up)))
  const h = (v: number) => `${(v / max) * 100}%`
  const tip = hover != null ? bars[hover] : null

  return (
    <div className={`ubars ${compact ? 'ubars-compact' : ''}`} onMouseLeave={() => setHover(null)}>
      <div className="ubars-axis" aria-hidden>
        <span className="num">{formatBytes(max, 0)}</span>
        <span className="num">{formatBytes(max / 2, 0)}</span>
        <span className="num">0</span>
      </div>
      <div className="ubars-plot" style={{ ['--n' as string]: bars.length }}>
        <div className="ubars-grid" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        {bars.map((b, i) => {
          const Tag = onSelect && !b.missing ? 'button' : 'div'
          return (
            <Tag
              key={b.key}
              {...(Tag === 'button' ? { type: 'button' as const, onClick: () => onSelect?.(b.key), 'aria-pressed': selected === b.key } : {})}
              className={`ubars-col ${b.missing ? 'is-missing' : ''} ${selected === b.key ? 'is-selected' : ''} ${
                selected && selected !== b.key ? 'is-dim' : ''
              }`}
              aria-label={`${b.label} 다운로드 ${formatBytes(b.down)}, 업로드 ${formatBytes(b.up)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
            >
              <span className="ubars-stack">
                {b.up > 0 && <span className="ubars-up" style={{ height: h(b.up) }} />}
                {b.down > 0 && <span className="ubars-down" style={{ height: h(b.down) }} />}
              </span>
              <span className="ubars-tick">{b.tick ?? ''}</span>
            </Tag>
          )
        })}
        {tip && (
          <div
            className="ubars-tip"
            role="tooltip"
            style={{ left: `calc(${((hover! + 0.5) / bars.length) * 100}%)` }}
            data-edge={hover! < bars.length * 0.2 ? 'start' : hover! > bars.length * 0.8 ? 'end' : undefined}
          >
            <p className="ubars-tip-title">{tip.label}</p>
            {tip.missing ? (
              <p className="ubars-tip-row">기록 없음</p>
            ) : (
              <>
                <p className="ubars-tip-row">
                  <span className="usage-key usage-key-down" aria-hidden />
                  다운로드 <b className="num">{formatBytes(tip.down)}</b>
                </p>
                <p className="ubars-tip-row">
                  <span className="usage-key usage-key-up" aria-hidden />
                  업로드 <b className="num">{formatBytes(tip.up)}</b>
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
