export function formatBytes(n: number | undefined | null, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : v >= 100 ? 0 : digits)} ${units[i]}`
}

/** bits per second → 사람이 읽는 단위 */
export function formatBps(bps: number | undefined | null): string {
  if (bps == null || !Number.isFinite(bps)) return '—'
  if (bps < 1_000) return `${Math.round(bps)} bps`
  if (bps < 1_000_000) return `${(bps / 1_000).toFixed(bps < 10_000 ? 1 : 0)} Kbps`
  if (bps < 1_000_000_000) return `${(bps / 1_000_000).toFixed(bps < 10_000_000 ? 1 : 0)} Mbps`
  return `${(bps / 1_000_000_000).toFixed(2)} Gbps`
}

export function splitBps(bps: number): { value: string; unit: string } {
  const [value, unit] = formatBps(bps).split(' ')
  return { value, unit }
}

export function formatDuration(sec: number | undefined | null, parts = 2): string {
  if (sec == null || !Number.isFinite(sec)) return '—'
  const s = Math.max(0, Math.floor(sec))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const out: string[] = []
  if (d) out.push(`${d}일`)
  if (h) out.push(`${h}시간`)
  if (m) out.push(`${m}분`)
  if (!d && !h) out.push(`${r}초`)
  return out.slice(0, parts).join(' ') || '0초'
}

export function formatClock(tsSec: number): string {
  const d = new Date(tsSec * 1000)
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatDateTime(tsSec: number): string {
  const d = new Date(tsSec * 1000)
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatNumber(n: number | undefined | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('ko-KR')
}

export type SignalTone = 'ok' | 'warn' | 'bad'

export function rssiTone(rssi: number | undefined): SignalTone {
  if (rssi == null) return 'warn'
  if (rssi >= -60) return 'ok'
  if (rssi >= -72) return 'warn'
  return 'bad'
}

export function rssiLabel(rssi: number | undefined): string {
  if (rssi == null) return '—'
  if (rssi >= -55) return '매우 좋음'
  if (rssi >= -65) return '좋음'
  if (rssi >= -72) return '보통'
  return '약함'
}

export function linkLabel(link: string | null | undefined): string {
  if (!link) return '연결 없음'
  const m = /^(\d+)([fh])$/.exec(link)
  if (!m) return link
  const speed = Number(m[1])
  const sp = speed >= 1000 ? `${speed / 1000}G` : `${speed}M`
  return `${sp} ${m[2] === 'f' ? '전이중' : '반이중'}`
}

export const bandLabel: Record<string, string> = {
  '2g': '2.4 GHz',
  '5g': '5 GHz',
  '6g': '6 GHz',
  '5g2': '5 GHz-2',
}

export function bandOf(bss: string | undefined): string | undefined {
  return bss?.split('.')[0]
}

export function isValidIPv4(v: string): boolean {
  const parts = v.split('.')
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)
}

export function isValidMac(v: string): boolean {
  return /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(v)
}

export function normalizeMac(v: string): string {
  return v.replace(/-/g, ':').toUpperCase()
}
