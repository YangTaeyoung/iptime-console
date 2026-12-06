/**
 * 손으로 그린 SVG 에셋. 색은 모두 디자인 토큰을 쓴다.
 * MeshHouse 는 어두운 스코프 화면(--scope-*) 위에, EmptyNetwork 는 일반 표면 위에 놓는다.
 */

function Router({ x, y, led, label }: { x: number; y: number; led: string; label: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-11 -9 L-14 -24 M11 -9 L14 -24" stroke="var(--scope-ink-2)" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="-18" y="-10" width="36" height="12" rx="3.5" fill="var(--scope-bg)" stroke="var(--scope-ink)" strokeWidth="1.4" />
      <circle cx="-9" cy="-4" r="1.6" fill={led} />
      <circle cx="-3" cy="-4" r="1.6" fill={led} opacity="0.55" />
      <text x="0" y="20" textAnchor="middle" className="ill-label">
        {label}
      </text>
    </g>
  )
}

function Waves({ x, y, color, delay = 0 }: { x: number; y: number; color: string; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke={color} strokeLinecap="round" strokeWidth="1.6">
      {[14, 24, 34].map((r, i) => (
        <path
          key={r}
          d={`M${-r * 0.82} ${-r * 0.57} A${r} ${r} 0 0 1 ${r * 0.82} ${-r * 0.57}`}
          className="ill-wave"
          style={{ animationDelay: `${delay + i * 0.35}s` }}
        />
      ))}
    </g>
  )
}

export function MeshHouse({ nodes }: { nodes?: { name: string; online: boolean }[] }) {
  const n = (i: number, fallback: string) => nodes?.[i]?.name ?? fallback
  const led = (i: number) => (nodes?.[i] && !nodes[i].online ? 'var(--red)' : 'var(--trace-5g)')
  return (
    <svg className="ill ill-house" viewBox="0 0 420 300" role="img" aria-label="집 안의 메시 공유기 세 대가 서로 연결된 그림">
      <defs>
        <pattern id="ill-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="var(--scope-grid)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="420" height="300" fill="url(#ill-grid)" />

      <path d="M58 128 L210 46 L362 128" fill="none" stroke="var(--scope-ink-2)" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M76 120 V270 H344 V120" fill="none" stroke="var(--scope-ink-2)" strokeWidth="1.6" />
      <path d="M76 196 H344 M210 196 V270" stroke="var(--scope-axis)" strokeWidth="1.4" />
      <path d="M20 270 H400" stroke="var(--scope-axis)" strokeWidth="1.4" />

      <path id="ill-wan" d="M4 250 H60 Q70 250 74 252 L120 252" fill="none" stroke="var(--trace-wan)" strokeWidth="2" strokeLinecap="round" />
      <circle r="3" fill="var(--trace-wan)" className="ill-pulse">
        <animateMotion dur="2.6s" repeatCount="indefinite" path="M4 250 H60 Q70 250 74 252 L120 252" />
      </circle>
      <text x="8" y="240" className="ill-label ill-label-wan">
        인터넷
      </text>

      <path d="M161 248 C176 226 184 196 192 180" fill="none" stroke="var(--trace-lan)" strokeWidth="1.6" strokeDasharray="4 4" className="ill-flow" />
      <path d="M228 180 C236 196 244 226 260 248" fill="none" stroke="var(--trace-lan)" strokeWidth="1.6" strokeDasharray="4 4" className="ill-flow" />

      <Waves x={210} y={160} color="var(--trace-2g)" delay={0.4} />
      <Waves x={143} y={232} color="var(--trace-5g)" />
      <Waves x={278} y={232} color="var(--trace-5g)" delay={0.8} />

      <Router x={210} y={182} led={led(1)} label={n(1, '침실')} />
      <Router x={143} y={254} led="var(--trace-wan)" label={n(0, '작업실')} />
      <Router x={278} y={254} led={led(2)} label={n(2, '거실')} />
    </svg>
  )
}

export function EmptyNetwork({ size = 72 }: { size?: number }) {
  return (
    <svg className="ill ill-empty" width={size} height={(size * 2) / 3} viewBox="0 0 96 64" aria-hidden>
      <g fill="none" stroke="var(--line-strong)" strokeLinecap="round" strokeWidth="1.6">
        <path d="M30 26 A24 24 0 0 1 66 26" strokeDasharray="3 4" />
        <path d="M37 32 A14 14 0 0 1 59 32" />
        <path d="M34 50 L31 38 M62 50 L65 38" />
      </g>
      <rect x="26" y="48" width="44" height="12" rx="4" fill="var(--surface-sunk)" stroke="var(--line-strong)" strokeWidth="1.6" />
      <circle cx="35" cy="54" r="1.8" fill="var(--ink-3)" />
      <circle cx="42" cy="54" r="1.8" fill="var(--line-strong)" />
    </svg>
  )
}
