import { isValidIPv4, isValidMac, normalizeMac } from '../../lib/format'

export type FwType = 'net' | 'url' | 'band'
export type FwPolicy = 'drop' | 'accept'
export type FwProto = '' | 'tcp' | 'udp' | 'icmp' | 'gre' | 'tcpudp'
export type FwDirection = 'out' | 'in' | 'both'
export type FwSched = 'weekly' | 'monthly' | 'once'
export type IntMode = 'all' | 'ip' | 'range' | 'mac'
export type ExtMode = 'all' | 'ip' | 'range'

interface IpRange {
  start?: string
  end?: string
}

export interface FwRuleRaw {
  name: string
  type: FwType
  active: boolean
  priority?: number
  running?: boolean
  policy?: string
  direction?: { inbound?: boolean; outbound?: boolean }
  filter?: {
    protocol?: { type?: string; port?: { start?: number; end?: number } }
    internal?: { ip?: IpRange; mac?: string }
    external?: { ip?: IpRange }
  }
  url?: string
  band?: string
  timer?: {
    repeat?: string
    wday?: string[]
    mday?: number[]
    hours?: { start?: string; end?: string }
    start?: string
    end?: string
  }
}

export interface FwDraft {
  name: string
  type: FwType
  active: boolean
  priority: number
  policy: FwPolicy
  direction: FwDirection
  proto: FwProto
  portStart: string
  portEnd: string
  intMode: IntMode
  intStart: string
  intEnd: string
  intMac: string
  extMode: ExtMode
  extStart: string
  extEnd: string
  url: string
  band: string
  sched: FwSched
  days: boolean[]
  mdays: number[]
  allDay: boolean
  hStart: string
  hEnd: string
  onceStart: string
  onceEnd: string
}

export const WDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const WDAY_KO = ['일', '월', '화', '수', '목', '금', '토']

export const protoLabel: Record<FwProto, string> = {
  '': '모든 프로토콜',
  tcp: 'TCP',
  udp: 'UDP',
  icmp: 'ICMP',
  gre: 'GRE',
  tcpudp: 'TCP+UDP',
}

export const typeLabel: Record<FwType, string> = {
  net: '인터넷 사용 제한',
  url: '사이트 접속 제한',
  band: 'WiFi 사용 차단',
}

export function newDraft(type: FwType): FwDraft {
  return {
    name: '',
    type,
    active: true,
    priority: 0,
    policy: 'drop',
    direction: 'out',
    proto: '',
    portStart: '',
    portEnd: '',
    intMode: 'ip',
    intStart: '',
    intEnd: '',
    intMac: '',
    extMode: 'all',
    extStart: '',
    extEnd: '',
    url: '',
    band: 'all',
    sched: 'weekly',
    days: [true, true, true, true, true, true, true],
    mdays: [],
    allDay: true,
    hStart: '00:00',
    hEnd: '00:00',
    onceStart: '',
    onceEnd: '',
  }
}

export function parseRule(r: FwRuleRaw): FwDraft {
  const d = newDraft(r.type)
  d.name = r.name ?? ''
  d.active = r.active !== false
  d.priority = r.priority ?? 0
  d.policy = r.policy === 'accept' ? 'accept' : 'drop'
  const inb = !!r.direction?.inbound
  const outb = r.direction?.outbound !== false
  d.direction = inb && outb ? 'both' : inb ? 'in' : 'out'
  const pr = r.filter?.protocol
  d.proto = (pr?.type as FwProto) ?? ''
  d.portStart = pr?.port?.start != null ? String(pr.port.start) : ''
  d.portEnd = pr?.port?.end != null ? String(pr.port.end) : ''
  const int = r.filter?.internal
  if (int?.ip?.start) {
    d.intMode = int.ip.end ? 'range' : 'ip'
    d.intStart = int.ip.start
    d.intEnd = int.ip.end ?? ''
  } else if (int?.mac) {
    d.intMode = 'mac'
    d.intMac = int.mac
  } else d.intMode = 'all'
  const ext = r.filter?.external
  if (ext?.ip?.start) {
    d.extMode = ext.ip.end ? 'range' : 'ip'
    d.extStart = ext.ip.start
    d.extEnd = ext.ip.end ?? ''
  } else d.extMode = 'all'
  d.url = r.url ?? ''
  d.band = r.band ?? 'all'
  const t = r.timer
  const repeat = t?.repeat ?? 'weekly'
  if (repeat === 'once') {
    d.sched = 'once'
    d.onceStart = t?.start ?? ''
    d.onceEnd = t?.end ?? ''
  } else {
    d.sched = repeat === 'monthly' ? 'monthly' : 'weekly'
    if (d.sched === 'monthly') d.mdays = (t?.mday ?? []).map(Number)
    else if (t?.wday?.length) d.days = WDAYS.map((w) => t.wday!.includes(w))
    d.hStart = t?.hours?.start ?? '00:00'
    d.hEnd = t?.hours?.end ?? '00:00'
    d.allDay = d.hStart === '00:00' && d.hEnd === '00:00'
  }
  return d
}

/** firewall/add·set params. current 를 주면 수정(set) 형식이다. */
export function toParams(d: FwDraft, current?: string): Record<string, unknown> {
  const p: Record<string, unknown> = { name: d.name, type: d.type, active: d.active }
  if (d.priority > 0) p.priority = d.priority
  if (current !== undefined) p.current = current
  const isNet = d.type === 'net'
  if (isNet || d.type === 'url') {
    p.policy = d.policy
    const filter: Record<string, unknown> = {}
    if (isNet) {
      const protocol: Record<string, unknown> = {}
      if (d.proto) protocol.type = d.proto
      if (d.proto && d.portStart) {
        const port: Record<string, number> = { start: Number(d.portStart) }
        if (d.portEnd) port.end = Number(d.portEnd)
        protocol.port = port
      }
      filter.protocol = protocol
    }
    const internal: Record<string, unknown> = {}
    if (d.intMode === 'ip' || d.intMode === 'range') {
      const ip: Record<string, string> = { start: d.intStart }
      if (d.intMode === 'range' && d.intEnd) ip.end = d.intEnd
      internal.ip = ip
    } else if (d.intMode === 'mac') internal.mac = normalizeMac(d.intMac)
    filter.internal = internal
    if (isNet) {
      const external: Record<string, unknown> = {}
      if (d.extMode !== 'all') {
        const ip: Record<string, string> = { start: d.extStart }
        if (d.extMode === 'range' && d.extEnd) ip.end = d.extEnd
        external.ip = ip
      }
      filter.external = external
    }
    p.filter = filter
  }
  if (isNet) p.direction = { inbound: d.direction !== 'out', outbound: d.direction !== 'in' }
  else if (d.type === 'url') p.url = d.url
  else if (d.type === 'band') p.band = d.band
  const hours = d.allDay ? { start: '00:00', end: '00:00' } : { start: d.hStart, end: d.hEnd }
  if (d.sched === 'once') {
    const timer: Record<string, string> = { repeat: 'once' }
    if (d.onceStart) timer.start = d.onceStart
    if (d.onceEnd) timer.end = d.onceEnd
    p.timer = timer
  } else if (d.sched === 'monthly') {
    p.timer = { repeat: 'monthly', mday: [...d.mdays].sort((a, b) => a - b), hours }
  } else {
    const some = d.days.some(Boolean) && !d.days.every(Boolean)
    const idx = some ? d.days.flatMap((on, i) => (on ? [i] : [])) : WDAYS.map((_, i) => i)
    p.timer = { wday: idx.map((i) => WDAYS[i]), hours }
  }
  return p
}

const isHm = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

export function validate(d: FwDraft, names: string[], current?: string): string | null {
  const name = d.name.trim()
  if (!name) return '규칙 이름을 입력하세요.'
  if (name !== current && names.includes(name)) return '같은 이름의 규칙이 이미 있습니다. 다른 이름을 쓰세요.'
  if (d.type === 'net' || d.type === 'url') {
    if ((d.intMode === 'ip' || d.intMode === 'range') && !isValidIPv4(d.intStart))
      return '내부 IP 주소를 192.168.0.10 같은 형식으로 입력하세요.'
    if (d.intMode === 'range' && !isValidIPv4(d.intEnd)) return '내부 IP 범위의 끝 주소를 입력하세요.'
    if (d.intMode === 'mac' && !isValidMac(d.intMac)) return 'MAC 주소를 AA:BB:CC:DD:EE:FF 형식으로 입력하세요.'
  }
  if (d.type === 'net') {
    if (d.extMode !== 'all' && !isValidIPv4(d.extStart)) return '외부 IP 주소를 바르게 입력하세요.'
    if (d.extMode === 'range' && !isValidIPv4(d.extEnd)) return '외부 IP 범위의 끝 주소를 입력하세요.'
    if (d.portStart) {
      const s = Number(d.portStart)
      if (!Number.isInteger(s) || s < 1 || s > 65535) return '목적지 포트는 1~65535 사이 숫자로 입력하세요.'
      if (d.portEnd && (Number(d.portEnd) < s || Number(d.portEnd) > 65535)) return '목적지 포트 범위의 끝은 시작보다 크거나 같아야 합니다.'
    }
  }
  if (d.type === 'url' && !d.url.trim()) return '막을 사이트 이름을 입력하세요.'
  if (d.sched === 'weekly' && !d.days.some(Boolean)) return '요일을 하나 이상 고르세요.'
  if (d.sched === 'monthly' && !d.mdays.length) return '날짜를 하나 이상 고르세요.'
  if (d.sched !== 'once' && !d.allDay) {
    if (!isHm(d.hStart) || !isHm(d.hEnd)) return '시간을 00:00 형식으로 입력하세요.'
    if (d.hStart === d.hEnd) return '시작 시간과 종료 시간이 같습니다. 하루 종일이면 "하루 종일"을 켜세요.'
  }
  return null
}

export function scheduleText(d: FwDraft): string {
  const hours = d.allDay ? '하루 종일' : `${d.hStart}~${d.hEnd}`
  if (d.sched === 'once') return `${d.onceStart || '?'} ~ ${d.onceEnd || '?'} 한 번`
  if (d.sched === 'monthly') return `매월 ${d.mdays.map((n) => `${n}일`).join(', ')} · ${hours}`
  const on = d.days.flatMap((v, i) => (v ? [i] : []))
  const days =
    on.length === 7 ? '매일' : on.join() === '1,2,3,4,5' ? '평일' : on.join() === '0,6' ? '주말' : on.map((i) => WDAY_KO[i]).join('·')
  return `${days} · ${hours}`
}

export function targetText(d: FwDraft): string {
  if (d.intMode === 'all') return '모든 내부 기기'
  if (d.intMode === 'mac') return d.intMac
  if (d.intMode === 'range') return `${d.intStart} ~ ${d.intEnd}`
  return d.intStart
}
