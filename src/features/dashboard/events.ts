import type { SyslogEntry } from '../../api/types'

export type EventKind = 'connect' | 'disconnect' | 'ip' | 'deny' | 'login' | 'security' | 'mesh' | 'system'

export interface ParsedEvent {
  id: number
  kind: EventKind
  time: Date
  text: string
  level: number
}

const kindRules: [RegExp, EventKind][] = [
  [/악성|공격|감지|차단|침입|flood|scan/i, 'security'],
  [/거부/, 'deny'],
  [/login|로그인|logout/i, 'login'],
  [/상태가 변경|agent|에이전트|메시|backhaul/i, 'mesh'],
  [/연결이 해제|연결을 해제|disconnect/i, 'disconnect'],
  [/연결되었습니다|connected/i, 'connect'],
  [/할당/, 'ip'],
]

export const kindMeta: Record<EventKind, { label: string; color: string }> = {
  connect: { label: '연결', color: 'var(--green)' },
  disconnect: { label: '해제', color: 'var(--ink-3)' },
  ip: { label: 'IP', color: 'var(--blue)' },
  deny: { label: '거부', color: 'var(--red)' },
  login: { label: '로그인', color: 'var(--ink)' },
  security: { label: '보안', color: 'var(--red)' },
  mesh: { label: '메시', color: 'var(--yellow)' },
  system: { label: '시스템', color: 'var(--ink-3)' },
}

function parseTime(ts: string): Date {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(ts.trim())
  if (!m) return new Date(NaN)
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
}

function tidy(msg: string): string {
  return msg
    .replace(/\s*\[([0-9A-F]{2}:){5}[0-9A-F]{2}\]/gi, '')
    .replace(/\(IP : ([\d.]+), MAC : [^)]+\)/, '($1)')
    .replace(/:\s*$/, '')
    .trim()
}

export function parseEvent(e: SyslogEntry): ParsedEvent {
  let kind: EventKind = 'system'
  for (const [re, k] of kindRules)
    if (re.test(e.message)) {
      kind = k
      break
    }
  return { id: e.id, kind, time: parseTime(e.timestamp), text: tidy(e.message), level: e.level }
}

const MAC_RE = /\b([0-9A-F]{2}:){5}[0-9A-F]{2}\b/gi

/** 메시지 안의 MAC 주소를 알려진 기기 이름으로 바꾼다 */
export function nameMacs(text: string, nameOf: (mac: string) => string | undefined): string {
  return text
    .replace(MAC_RE, (m) => nameOf(m.toUpperCase()) ?? m)
    .replace(/IP ([\d.]+)을\(를\) (.+?)이\(가\) 할당 받았습니다/, '$2 ← IP $1 할당')
    .replace(/(.+?)가 IP ([\d.]+)를 거부하였습니다\.?/, '$1 IP $2 거부')
}
