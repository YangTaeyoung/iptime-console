import type { SVGProps } from 'react'

const paths: Record<string, string> = {
  chevron: 'M5 8l5 5 5-5',
  'chevron-right': 'M8 5l5 5-5 5',
  check: 'M4 10.5l4 4 8-9',
  close: 'M5 5l10 10M15 5L5 15',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  info: 'M10 9v5M10 6.2v.1M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z',
  alert: 'M10 7v4M10 13.7v.1M8.7 3.3L2.4 14.6A1.5 1.5 0 0 0 3.7 17h12.6a1.5 1.5 0 0 0 1.3-2.4L11.3 3.3a1.5 1.5 0 0 0-2.6 0z',
  trash: 'M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6',
  edit: 'M12.5 4.5l3 3L7 16H4v-3l8.5-8.5z',
  refresh: 'M15.5 8A6 6 0 0 0 4.6 6.5M4.5 12a6 6 0 0 0 10.9 1.5M15.5 3.5V8H11M4.5 16.5V12H9',
  logout: 'M8 4H4v12h4M12 6.5L15.5 10 12 13.5M15.5 10H8',
  menu: 'M3 6h14M3 10h14M3 14h14',
  search: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM13.5 13.5L17 17',
  up: 'M10 16V4M5 9l5-5 5 5',
  down: 'M10 4v12M5 11l5 5 5-5',
  power: 'M10 3v7M6.3 5.5a6 6 0 1 0 7.4 0',
  copy: 'M7 7h9v9H7zM4 13V4h9',
  eye: 'M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10zM10 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  'eye-off': 'M3 3l14 14M8.3 5A8 8 0 0 1 10 4.5c5 0 8 5.5 8 5.5a14 14 0 0 1-2.3 2.9M12 15.2a7 7 0 0 1-2 .3c-5 0-8-5.5-8-5.5a14 14 0 0 1 3-3.4',
  external: 'M11 4h5v5M16 4l-7 7M8 5H4v11h11v-4',
  drag: 'M7 5h.1M13 5h.1M7 10h.1M13 10h.1M7 15h.1M13 15h.1',
}

export type IconName = keyof typeof paths

export function Icon({ name, ...rest }: { name: IconName | string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
      focusable="false"
      {...rest}
    >
      <path d={paths[name] ?? ''} />
    </svg>
  )
}
