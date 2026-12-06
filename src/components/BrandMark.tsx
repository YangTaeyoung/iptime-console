export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="var(--scope-bg)" />
      <path d="M4 16h24M16 5v22" stroke="var(--scope-axis)" strokeWidth="1" />
      <path
        d="M4 18c3 0 3.5-9 6.5-9S13 23 16 23s3.5-12 6.5-12S25.5 17 28 17"
        fill="none"
        stroke="var(--trace-wan)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  )
}
