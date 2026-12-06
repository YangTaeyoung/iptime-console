import { useRpc } from '../../api/hooks'
import type { Station } from '../../api/types'
import { Select } from '../../components/ui'

export function useStations() {
  return useRpc<Station[]>('network/interface/lan/stations', undefined, { staleTime: 15_000 })
}

export function stationTitle(s: Station): string {
  return s.info.name?.trim() || s.info.product_name?.trim() || ''
}

export function stationLabel(s: Station): string {
  const name = stationTitle(s)
  return name ? `${name} · ${s.info.ip || s.mac}` : s.info.ip || s.mac
}

/** 접속 기기 목록에서 하나를 고르면 그 기기를 넘겨주는 선택 상자 */
export function StationPicker({
  onPick,
  need = 'mac',
  label = '접속 기기에서 고르기',
}: {
  onPick: (station: Station) => void
  need?: 'ip' | 'mac'
  label?: string
}) {
  const q = useStations()
  const list = (q.data ?? []).filter((s) => (need === 'ip' ? !!s.info.ip : !!s.mac))
  const sorted = [...list].sort((a, b) => stationLabel(a).localeCompare(stationLabel(b), 'ko'))
  return (
    <Select
      aria-label={label}
      value=""
      disabled={q.isLoading || !sorted.length}
      onChange={(e) => {
        const s = sorted.find((x) => x.mac === e.target.value)
        if (s) onPick(s)
      }}
      options={[
        { value: '', label: q.isLoading ? '기기 목록을 불러오는 중…' : sorted.length ? label : '접속한 기기가 없습니다' },
        ...sorted.map((s) => ({ value: s.mac, label: stationLabel(s) })),
      ]}
    />
  )
}

/** MAC 을 비교용 형태(대문자, 콜론 구분)로 맞춘다 */
export function macKey(mac: string | undefined | null): string {
  return (mac ?? '').replace(/-/g, ':').toUpperCase()
}

/** "100Mbps"·"1Gbps"·"512Kbps" 를 Mbps 숫자로 바꾼다. 해석할 수 없으면 0 */
export function toMbps(v: string | number | undefined | null): number {
  if (typeof v === 'number') return v
  const m = /^\s*([\d.]+)\s*(G|M|K)?bps\s*$/i.exec(v ?? '')
  if (!m) return 0
  const n = Number(m[1])
  const unit = (m[2] ?? '').toUpperCase()
  if (unit === 'G') return n * 1000
  if (unit === 'K') return n / 1000
  if (unit === 'M') return n
  return n / 1_000_000
}

export function formatMbps(n: number): string {
  if (!n) return '제한 없음'
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000} Gbps`
  return `${n} Mbps`
}

export function intOrNull(v: string): number | null {
  if (!/^\d+$/.test(v.trim())) return null
  return Number(v.trim())
}
