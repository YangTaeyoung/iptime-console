import { useRpc } from '../../api/hooks'
import type { Station } from '../../api/types'
import { Select } from '../../components/ui'

export interface SessionInfo {
  type: string
  ip: string
  location: string
  mac: string
  timeout: number
  level: string
}

export function useStations() {
  return useRpc<Station[]>('network/interface/lan/stations', undefined, { staleTime: 15_000 })
}

export function useSession() {
  return useRpc<SessionInfo>('session/info', undefined, { staleTime: 60_000 })
}

export function stationLabel(s: Station): string {
  const name = s.info.name?.trim() || s.info.product_name?.trim()
  return name ? `${name} · ${s.info.ip || s.mac}` : s.info.ip || s.mac
}

/** 접속 기기 목록에서 하나를 골라 그 기기의 IP 또는 MAC 을 돌려주는 선택 상자 */
export function StationPicker({
  pick,
  onPick,
  label = '접속 기기에서 고르기',
}: {
  pick: 'ip' | 'mac'
  onPick: (value: string, station: Station) => void
  label?: string
}) {
  const q = useStations()
  const list = (q.data ?? []).filter((s) => (pick === 'ip' ? !!s.info.ip : !!s.mac))
  const sorted = [...list].sort((a, b) => stationLabel(a).localeCompare(stationLabel(b), 'ko'))
  return (
    <Select
      aria-label={label}
      value=""
      disabled={q.isLoading || !sorted.length}
      onChange={(e) => {
        const s = sorted.find((x) => x.mac === e.target.value)
        if (s) onPick(pick === 'ip' ? s.info.ip : s.mac, s)
      }}
      options={[
        { value: '', label: q.isLoading ? '기기 목록을 불러오는 중…' : sorted.length ? label : '접속한 기기가 없습니다' },
        ...sorted.map((s) => ({ value: s.mac, label: stationLabel(s) })),
      ]}
    />
  )
}

export function ipToNum(ip: string): number {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
}

export function ipInRange(ip: string, start: string, end?: string | null): boolean {
  if (!ip || !start) return false
  const v = ipToNum(ip)
  const s = ipToNum(start)
  const e = end ? ipToNum(end) : s
  return v >= Math.min(s, e) && v <= Math.max(s, e)
}

export function isPort(v: unknown): boolean {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 65535
}

export function portRange(start?: number | null, end?: number | null): string {
  if (start == null || start < 0) return '—'
  return end != null && end > 0 && end !== start ? `${start}–${end}` : String(start)
}

export function toNum(v: string): number | null {
  if (v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
