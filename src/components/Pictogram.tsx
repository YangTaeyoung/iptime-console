export type DeviceKind =
  | 'computer'
  | 'laptop'
  | 'phone'
  | 'tablet'
  | 'tv'
  | 'plug'
  | 'light'
  | 'aircon'
  | 'speaker'
  | 'console'
  | 'printer'
  | 'camera'
  | 'router'
  | 'nas'
  | 'watch'
  | 'appliance'
  | 'sensor'
  | 'hub'
  | 'robot'
  | 'air'
  | 'unknown'

const rules: [RegExp, DeviceKind][] = [
  [/ax\d{3,5}|ipTIME|공유기|router|archer|extender|mesh/i, 'router'],
  [/센서|sensor|ms600/i, 'sensor'],
  [/smart ?things|station|허브|hub|home ?mini|homey|zigbee/i, 'hub'],
  [/청소기|robot|roborock|로보락|룸바|roomba/i, 'robot'],
  [/공기 ?청정|제습|가습|purifier|dehumid/i, 'air'],
  [/세탁|건조기|냉장고|정수기|밥솥|에어프라이|식기세척|전자레인지|보일러|오븐|인덕션|미용|washer|dryer|fridge/i, 'appliance'],
  [/모니터|monitor/i, 'tv'],
  [/mac ?studio|mac-studio|imac|mac ?mini|^mac$|desktop|pc\b|데스크|컴퓨터|nuc|server|서버/i, 'computer'],
  [/macbook|laptop|노트북|gram|thinkpad|surface/i, 'laptop'],
  [/ipad|tab\b|tablet|태블릿|galaxy ?tab/i, 'tablet'],
  [/watch|워치/i, 'watch'],
  [/iphone|phone|폰|galaxy|s2\d|pixel|android-|sm-/i, 'phone'],
  [/tv|티비|chromecast|android ?tv|apple ?tv|tizen|webos|fire ?stick/i, 'tv'],
  [/에어컨|aircon|ac\b|냉방/i, 'aircon'],
  [/조명|light|lamp|bulb|hue|전구/i, 'light'],
  [/플러그|plug|전원|outlet|socket|switch|스위치|p1\d\d\b|tapo/i, 'plug'],
  [/speaker|스피커|homepod|echo|nest ?audio|sonos/i, 'speaker'],
  [/ps[45]|playstation|xbox|switch ?oled|nintendo|게임/i, 'console'],
  [/printer|프린터|epson|canon|brother/i, 'printer'],
  [/cam|카메라|cctv|doorbell|초인종/i, 'camera'],
  [/nas|synology|qnap|diskstation/i, 'nas'],
]

export function guessKind(name: string | undefined, productName?: string): DeviceKind {
  const s = `${name ?? ''} ${productName ?? ''}`
  for (const [re, k] of rules) if (re.test(s)) return k
  return 'unknown'
}

export const kindLabel: Record<DeviceKind, string> = {
  computer: '컴퓨터',
  laptop: '노트북',
  phone: '휴대폰',
  tablet: '태블릿',
  tv: 'TV',
  plug: '스마트 플러그',
  light: '조명',
  aircon: '에어컨',
  speaker: '스피커',
  console: '게임기',
  printer: '프린터',
  camera: '카메라',
  router: '공유기',
  nas: 'NAS',
  watch: '워치',
  appliance: '가전',
  sensor: '센서',
  hub: '스마트 허브',
  robot: '로봇 청소기',
  air: '공기 관리',
  unknown: '기타 기기',
}

/** 기기 종류별 기하 픽토그램. 24 그리드, 단색 면. */
export function Pictogram({ kind, color = 'currentColor', size = 28 }: { kind: DeviceKind; color?: string; size?: number }) {
  const f = { fill: color }
  let shape
  switch (kind) {
    case 'computer':
      shape = (
        <>
          <rect x="2" y="4" width="20" height="12" {...f} />
          <rect x="9" y="18" width="6" height="2" {...f} />
        </>
      )
      break
    case 'laptop':
      shape = (
        <>
          <rect x="4" y="5" width="16" height="10" {...f} />
          <rect x="1" y="17" width="22" height="2" {...f} />
        </>
      )
      break
    case 'phone':
      shape = (
        <>
          <rect x="7" y="2" width="10" height="20" {...f} />
          <rect x="10" y="18" width="4" height="1.5" fill="var(--surface)" />
        </>
      )
      break
    case 'tablet':
      shape = (
        <>
          <rect x="4" y="2" width="16" height="20" {...f} />
          <rect x="10" y="18.5" width="4" height="1.5" fill="var(--surface)" />
        </>
      )
      break
    case 'watch':
      shape = (
        <>
          <rect x="9" y="1" width="6" height="22" {...f} />
          <rect x="6" y="6" width="12" height="12" {...f} />
        </>
      )
      break
    case 'tv':
      shape = (
        <>
          <rect x="1" y="4" width="22" height="13" {...f} />
          <rect x="6" y="19" width="12" height="2" {...f} />
        </>
      )
      break
    case 'plug':
      shape = (
        <>
          <rect x="5" y="5" width="14" height="14" {...f} />
          <rect x="9" y="9" width="2" height="4" fill="var(--surface)" />
          <rect x="13" y="9" width="2" height="4" fill="var(--surface)" />
        </>
      )
      break
    case 'light':
      shape = (
        <>
          <circle cx="12" cy="10" r="7" {...f} />
          <rect x="9" y="18" width="6" height="3" {...f} />
        </>
      )
      break
    case 'aircon':
      shape = (
        <>
          <rect x="1" y="6" width="22" height="9" {...f} />
          <rect x="4" y="17" width="2" height="4" {...f} />
          <rect x="11" y="17" width="2" height="4" {...f} />
          <rect x="18" y="17" width="2" height="4" {...f} />
        </>
      )
      break
    case 'speaker':
      shape = (
        <>
          <rect x="6" y="2" width="12" height="20" {...f} />
          <circle cx="12" cy="14" r="3.5" fill="var(--surface)" />
        </>
      )
      break
    case 'console':
      shape = (
        <>
          <rect x="2" y="7" width="20" height="10" {...f} />
          <rect x="5" y="11" width="5" height="2" fill="var(--surface)" />
          <circle cx="17" cy="12" r="1.6" fill="var(--surface)" />
        </>
      )
      break
    case 'printer':
      shape = (
        <>
          <rect x="6" y="2" width="12" height="6" {...f} />
          <rect x="2" y="9" width="20" height="9" {...f} />
          <rect x="6" y="15" width="12" height="7" {...f} />
        </>
      )
      break
    case 'camera':
      shape = (
        <>
          <circle cx="12" cy="11" r="8" {...f} />
          <circle cx="12" cy="11" r="3" fill="var(--surface)" />
          <rect x="10" y="19" width="4" height="3" {...f} />
        </>
      )
      break
    case 'router':
      shape = (
        <>
          <rect x="2" y="12" width="20" height="8" {...f} />
          <rect x="5" y="3" width="2" height="9" {...f} />
          <rect x="11" y="3" width="2" height="9" {...f} />
          <rect x="17" y="3" width="2" height="9" {...f} />
        </>
      )
      break
    case 'nas':
      shape = (
        <>
          <rect x="5" y="2" width="14" height="20" {...f} />
          <rect x="8" y="6" width="8" height="2" fill="var(--surface)" />
          <rect x="8" y="11" width="8" height="2" fill="var(--surface)" />
        </>
      )
      break
    case 'appliance':
      shape = (
        <>
          <rect x="4" y="2" width="16" height="20" {...f} />
          <circle cx="12" cy="13" r="4.5" fill="var(--surface)" />
          <rect x="7" y="4.5" width="4" height="2" fill="var(--surface)" />
        </>
      )
      break
    case 'sensor':
      shape = (
        <>
          <circle cx="12" cy="12" r="4" {...f} />
          <circle cx="12" cy="12" r="9" fill="none" stroke={color} strokeWidth="2.5" />
        </>
      )
      break
    case 'hub':
      shape = (
        <>
          <rect x="3" y="9" width="18" height="10" {...f} />
          <rect x="7" y="4" width="10" height="3" {...f} />
        </>
      )
      break
    case 'robot':
      shape = (
        <>
          <circle cx="12" cy="12" r="10" {...f} />
          <rect x="7" y="7" width="10" height="3" fill="var(--surface)" />
        </>
      )
      break
    case 'air':
      shape = (
        <>
          <rect x="6" y="2" width="12" height="20" {...f} />
          <rect x="9" y="5" width="6" height="1.6" fill="var(--surface)" />
          <rect x="9" y="8" width="6" height="1.6" fill="var(--surface)" />
          <rect x="9" y="11" width="6" height="1.6" fill="var(--surface)" />
        </>
      )
      break
    default:
      shape = (
        <>
          <rect x="4" y="4" width="16" height="16" fill="none" stroke={color} strokeWidth="2.5" />
          <rect x="10" y="10" width="4" height="4" {...f} />
        </>
      )
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false">
      {shape}
    </svg>
  )
}
