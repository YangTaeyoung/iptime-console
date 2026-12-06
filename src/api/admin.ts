import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { admin } from '../features/mcp/api'

export { admin, AdminError } from '../features/mcp/api'

export interface BookDevice {
  firstSeen: string | null
  lastSeen: string
  name: string | null
  vendor: string | null
  random: boolean
}

export interface DeviceBookData {
  aliases: Record<string, string>
  devices: Record<string, BookDevice>
}

export type ServerEventType =
  | 'new_device'
  | 'node_down'
  | 'node_up'
  | 'wan_down'
  | 'wan_up'
  | 'internet_down'
  | 'internet_up'
  | 'backup_failed'

export interface ServerEvent {
  at: string
  type: ServerEventType
  mac?: string
  name?: string | null
  vendor?: string | null
  random?: boolean
  ip?: string | null
  node?: string | null
  seconds?: number
  error?: string
}

/** 서버의 기기 장부(별명·제조사·처음 본 시각). 서버를 못 쓰면 data 가 undefined 로 남는다. */
export function useDeviceBook() {
  return useQuery({ queryKey: ['admin', 'devices'], queryFn: () => admin<DeviceBookData>('/devices'), staleTime: 60_000, retry: false })
}

export function useSetAlias() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ mac, alias }: { mac: string; alias: string }) =>
      admin<DeviceBookData>(`/devices/${mac.toUpperCase()}`, { method: 'PUT', body: JSON.stringify({ alias }) }),
    onSuccess: (data) => qc.setQueryData(['admin', 'devices'], data),
  })
}

export function useServerEvents(limit = 50) {
  return useQuery({
    queryKey: ['admin', 'events', limit],
    queryFn: () => admin<{ events: ServerEvent[] }>(`/events?limit=${limit}`).then((r) => r.events),
    refetchInterval: 60_000,
    retry: false,
  })
}
