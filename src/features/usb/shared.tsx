import { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import type { ConfigHandle } from '../../components/patterns'
import { Status, type StatusTone } from '../../components/ui'
import { toast } from '../../components/toast'
import { deepEqual, getIn, setIn, type Path } from '../../lib/obj'
import '../vpn/vpn.css'

export { SecretInput, useInvalidate } from '../vpn/shared'

export type UsbService = 'ftp' | 'samba' | 'url' | 'cloudbackup' | 'iptimecloud' | 'torrent' | 'media' | 'cupsd' | 'tethering'

export interface ServiceStatus {
  service: UsbService | string
  status: string
}

export const serviceLabel: Record<string, string> = {
  ftp: 'FTP',
  samba: '윈도우 파일 공유',
  url: 'URL 서비스',
  cloudbackup: '클라우드 백업',
  iptimecloud: 'ipTIME Cloud',
  torrent: '토렌트',
  media: '미디어 서버',
  cupsd: '네트워크 프린터',
  tethering: 'USB 테더링',
}

const statusMeta: Record<string, { tone: StatusTone; label: string }> = {
  STARTED: { tone: 'ok', label: '동작 중' },
  STOPPED: { tone: 'idle', label: '꺼짐' },
  NOUSB: { tone: 'warn', label: 'USB 없음' },
  TRYING: { tone: 'warn', label: '준비 중' },
  NOSPACE: { tone: 'bad', label: '저장 공간 부족' },
}

export function ServiceStatusMark({ status }: { status: string | undefined }) {
  const m = statusMeta[status ?? ''] ?? { tone: 'idle' as const, label: status ?? '확인 중' }
  return <Status tone={m.tone}>{m.label}</Status>
}

export function useServiceStatus(service: string) {
  const q = useRpc<ServiceStatus[]>('usb/service/status', undefined, { refetchInterval: 10_000 })
  return q.data?.find((s) => s.service === service)?.status
}

export interface MountList {
  mount: { devname: string; path: string; filesystem: string }[]
  folder: { name: string }[]
}

export function useFolders() {
  const q = useRpc<MountList>('usb/mount/list')
  return { folders: q.data?.folder.map((f) => f.name) ?? [], mounts: q.data?.mount ?? [], query: q }
}

/**
 * 조회·저장을 직접 주입하는 설정 핸들. ConfigForm 에 그대로 넘긴다.
 * 저장이 성공하면 usb/service/apply 로 서비스를 다시 띄운다.
 */
export function useServiceConfig<T>({
  key,
  load,
  save,
  service,
  invalidate = [],
}: {
  key: string
  load: () => Promise<T>
  save: (draft: T, original: T) => Promise<unknown>
  service?: string
  invalidate?: string[]
}): ConfigHandle<T> {
  const qc = useQueryClient()
  const query = useQuery<T, Error, T, readonly unknown[]>({ queryKey: ['rpc', key, 'composite'], queryFn: load })
  const [draft, setDraft] = useState<T | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)

  useEffect(() => {
    if (query.data !== undefined) setDraft(query.data)
  }, [query.data])

  const dirty = draft !== undefined && query.data !== undefined && !deepEqual(draft, query.data)
  const set = useCallback((path: Path, value: unknown) => setDraft((d) => (d === undefined ? d : setIn(d, path, value))), [])
  const get = useCallback(<V,>(path: Path) => getIn<V>(draft, path), [draft])
  const reset = useCallback(() => {
    setDraft(query.data)
    setSaveError(null)
  }, [query.data])

  const doSave = useCallback(async () => {
    if (draft === undefined || query.data === undefined) return
    setSaving(true)
    setSaveError(null)
    try {
      await save(draft, query.data)
      if (service) await rpc('usb/service/apply', [service])
      await qc.invalidateQueries({ queryKey: ['rpc', key] })
      for (const m of [...invalidate, 'usb/service/status']) qc.invalidateQueries({ queryKey: ['rpc', m] })
      toast('저장했습니다.')
    } catch (e) {
      setSaveError(e)
      toast(describeError(e), 'bad')
    } finally {
      setSaving(false)
    }
  }, [draft, query.data, save, service, qc, key, invalidate])

  return {
    query,
    draft,
    setDraft,
    set,
    get,
    dirty,
    save: doSave,
    saving,
    saveError,
    reset,
    original: query.data,
  } as unknown as ConfigHandle<T>
}

/** "931.5 GB" 같은 공유기 표기 → 바이트 */
export function parseSize(s: string | undefined): number | null {
  if (!s) return null
  const m = /^([\d.]+)\s*([KMGTP]?B?)$/i.exec(s.trim())
  if (!m) return null
  const unit = m[2].toUpperCase().replace('B', '')
  const pow = { '': 0, K: 1, M: 2, G: 3, T: 4, P: 5 }[unit] ?? 0
  return Number(m[1]) * 1024 ** pow
}

export function folderOptions(folders: string[], current: string, allLabel?: string) {
  const list = current && !folders.includes(current) ? [current, ...folders] : folders
  return [...(allLabel !== undefined ? [{ value: '', label: allLabel }] : []), ...list.map((f) => ({ value: f, label: f }))]
}
