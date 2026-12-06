export type RoutineActionName = 'activate' | 'deactivate' | 'start' | 'stop' | 'clear'

export interface RoutineAction {
  type: string
  name: string
  action: RoutineActionName
}

export interface Leaf {
  field: 'datetime' | 'time' | 'day_of_week' | 'day_of_month'
  operator: string
  value: string | number
}

export type Cond = Leaf | { and: Cond[] } | { or: Cond[] }

export interface Routine {
  id?: string
  if: Cond
  then: RoutineAction[]
  else?: RoutineAction[]
  oneshot?: boolean
  enabled: boolean
}

export interface RoutineService {
  service: string
  group: string
  actions: RoutineActionName[]
  list: string | null
  available: string | null
}

export interface RoutineStatus {
  id: string
  expected: boolean | null
  current: boolean
}

/** 화면에서 편집하는 단순 형태: 요일 + 시작(+종료) 시각 */
export interface Schedule {
  days: number[]
  start: string
  end: string
}

export const dayNames = ['일', '월', '화', '수', '목', '금', '토']

export const serviceLabel: Record<string, string> = {
  cloudbackup: 'Cloud 백업',
  cupsd: '네트워크 프린터 서버',
  firewall: '방화벽',
  'firmware.upgrade': '펌웨어 업그레이드',
  ftp: 'FTP 서버',
  iptimecloud: 'ipTIME Cloud',
  l2tp: 'L2TP 서버',
  led: 'LED',
  media: '미디어 서버',
  mudfish: '게이밍 VPN',
  portforward: '포트포워드',
  pptp: 'PPTP 서버',
  reboot: '공유기 재시작',
  routine: '스케줄',
  samba: '윈도우 파일 공유',
  syslog_email: '시스템 로그 메일 전송',
  tethering: 'USB 테더링',
  torrent: '토렌트',
  url: 'URL 서비스',
  'wg.client': 'WireGuard 클라이언트',
  'wg.server': 'WireGuard 서버',
  wol: '원격 켜기',
}

export const groupLabel: Record<string, string> = { system: '시스템', vpn: 'VPN 서버', usb: 'USB 서비스' }

export const actionLabel: Record<RoutineActionName, string> = {
  activate: '켜기',
  deactivate: '끄기',
  start: '시작',
  stop: '중지',
  clear: '초기화',
}

export function opposite(a: RoutineActionName): RoutineActionName | null {
  switch (a) {
    case 'start':
      return 'stop'
    case 'stop':
      return 'start'
    case 'activate':
      return 'deactivate'
    case 'deactivate':
      return 'activate'
    default:
      return null
  }
}

function timeValue(hhmm: string): string {
  return hhmm.split(':').length < 3 ? `${hhmm}:00` : hhmm
}

function dayCond(days: number[]): Cond | null {
  const leaves: Leaf[] = [...days].sort((a, b) => a - b).map((d) => ({ field: 'day_of_week', operator: '==', value: String(d) }))
  if (!leaves.length) return null
  return leaves.length === 1 ? leaves[0] : { or: leaves }
}

function andOf(list: (Cond | null)[]): Cond {
  const c = list.filter((x): x is Cond => x !== null)
  return c.length === 1 ? c[0] : { and: c }
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** 요일·시각을 공유기 조건식으로 만든다 */
export function buildCondition(s: Schedule): Cond {
  const days = dayCond(s.days)
  if (!s.end) return andOf([days, { field: 'time', operator: '==', value: timeValue(s.start) }])
  if (minutes(s.end) < minutes(s.start)) {
    const next = dayCond(s.days.map((d) => (d + 1) % 7))
    return {
      or: [
        andOf([days, { field: 'time', operator: '>=', value: timeValue(s.start) }]),
        andOf([next, { field: 'time', operator: '<', value: timeValue(s.end) }]),
      ],
    }
  }
  return andOf([days, { field: 'time', operator: '>=', value: timeValue(s.start) }, { field: 'time', operator: '<=', value: timeValue(s.end) }])
}

function isLeaf(c: Cond): c is Leaf {
  return (c as Leaf).field !== undefined
}

function hhmm(v: string | number): string {
  return String(v).split(':').slice(0, 2).join(':')
}

function parseDays(c: Cond): number[] | null {
  if (isLeaf(c)) return c.field === 'day_of_week' && c.operator === '==' ? [Number(c.value)] : null
  if ('or' in c) {
    const out: number[] = []
    for (const x of c.or) {
      if (!isLeaf(x) || x.field !== 'day_of_week' || x.operator !== '==') return null
      out.push(Number(x.value))
    }
    return out
  }
  return null
}

function parsePart(c: Cond): { days: number[]; times: Leaf[] } | null {
  const parts = isLeaf(c) ? [c] : 'and' in c ? c.and : null
  if (!parts) return null
  let days: number[] | null = null
  const times: Leaf[] = []
  for (const p of parts) {
    if (isLeaf(p) && p.field === 'time') times.push(p)
    else {
      const d = parseDays(p)
      if (!d || days) return null
      days = d
    }
  }
  return days ? { days, times } : null
}

/** 공유기 조건식을 요일·시각 형태로 되돌린다. 이 화면이 만드는 모양이 아니면 null */
export function parseCondition(c: Cond): Schedule | null {
  if (!isLeaf(c) && 'or' in c && c.or.length === 2 && c.or.every((x) => !parseDays(x))) {
    const a = parsePart(c.or[0])
    const b = parsePart(c.or[1])
    if (!a || !b || a.times.length !== 1 || b.times.length !== 1) return null
    if (a.times[0].operator !== '>=' || b.times[0].operator !== '<') return null
    return { days: a.days, start: hhmm(a.times[0].value), end: hhmm(b.times[0].value) }
  }
  const p = parsePart(c)
  if (!p) return null
  if (p.times.length === 1 && p.times[0].operator === '==') return { days: p.days, start: hhmm(p.times[0].value), end: '' }
  if (p.times.length === 2) {
    const ge = p.times.find((t) => t.operator === '>=')
    const le = p.times.find((t) => t.operator === '<=')
    if (ge && le) return { days: p.days, start: hhmm(ge.value), end: hhmm(le.value) }
  }
  return null
}

export function daysText(days: number[]): string {
  const k = [...days].sort((a, b) => a - b).join(',')
  if (k === '0,1,2,3,4,5,6') return '매일'
  if (k === '1,2,3,4,5') return '평일'
  if (k === '0,6') return '주말'
  return [...days].sort((a, b) => a - b).map((d) => dayNames[d]).join('·')
}

function leafText(l: Leaf): string {
  const v = String(l.value)
  switch (l.field) {
    case 'day_of_week':
      return `${dayNames[Number(v)] ?? v}요일`
    case 'day_of_month':
      return `매월 ${v}일`
    case 'time':
      return `${hhmm(v)} ${l.operator === '==' ? '' : l.operator}`.trim()
    case 'datetime':
      return `${v.replace('T', ' ').slice(0, 16)} ${l.operator === '==' ? '' : l.operator}`.trim()
  }
}

function condText(c: Cond): string {
  if (isLeaf(c)) return leafText(c)
  if ('and' in c) return c.and.map(condText).join(' 그리고 ')
  return c.or.map(condText).join(' 또는 ')
}

export function scheduleText(c: Cond): string {
  const s = parseCondition(c)
  if (!s) return condText(c)
  if (!s.end) return `${daysText(s.days)} ${s.start}`
  const overnight = minutes(s.end) < minutes(s.start)
  return `${daysText(s.days)} ${s.start} ~ ${overnight ? '다음 날 ' : ''}${s.end}`
}

export function actionText(a: RoutineAction): string {
  const svc = serviceLabel[a.type] ?? a.type
  return `${svc}${a.name ? ` (${a.name})` : ''} ${actionLabel[a.action] ?? a.action}`
}
