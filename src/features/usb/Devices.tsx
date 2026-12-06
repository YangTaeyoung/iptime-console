import { useEffect, useRef, useState } from 'react'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { Page } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Button, Dialog, Empty, ErrorNotice, Field, Notice, Section, Select, Skeleton, Status, Tag, TextInput } from '../../components/ui'
import { formatBytes } from '../../lib/format'
import { toast } from '../../components/toast'
import { ServiceStatusMark, parseSize, serviceLabel, useInvalidate, type ServiceStatus } from './shared'

interface UsbStorage {
  devname: string
  mountpath?: string
  filesystem?: string
  totalsize?: string
  freesize?: string
  totalsize_numeric?: number
  startsector?: number
  sectorsize?: number
  status?: string
}

interface UsbDevice {
  devname: string
  slotid: number
  manufacturer?: string
  type: 'storage' | 'printer' | 'cdc' | 'unknown' | string
  part_table?: string
  storage?: UsbStorage[]
  printer?: { maxspoolsize?: number; spoolusage?: number; status?: string }
  cdc?: { status?: string }
  unknown?: { status?: string }
}

interface UsbInfo {
  numb_of_slot: number
  device_list: UsbDevice[]
}

const MIN_PART = 500 * 1024 * 1024
const MBR_MAX_PARTS = 4

const typeLabel: Record<string, string> = { storage: '저장장치', printer: '프린터', cdc: 'USB 테더링 장치', unknown: '기타 장치' }

const FS_FORMAT: Record<string, string> = { EXT4: 'ext4/format', NTFS: 'ntfs/format', FAT32: 'fat32/format', VFAT: 'fat32/format', EXFAT: 'exfat/format' }

const fsHint: Record<string, string> = {
  EXT4: 'Linux 전용입니다. Windows·Mac 에 꽂으면 읽지 못합니다.',
  NTFS: 'Windows·Linux 는 읽고 쓰기, Mac 은 읽기만 됩니다.',
  FAT32: '어디서나 읽히지만 4GB 보다 큰 파일은 담지 못합니다.',
  EXFAT: 'Windows·Mac·Linux 모두에서 읽고 씁니다.',
}

function isFree(s: UsbStorage) {
  return s.filesystem === 'FREE'
}

function isMounted(s: UsbStorage) {
  return s.status === 'USB_CONNECTED' && !isFree(s) && s.filesystem !== 'UNFORMATTED' && !!s.mountpath
}

function partStatus(s: UsbStorage) {
  if (isFree(s)) return <Status tone="idle">빈 영역</Status>
  if (s.filesystem === 'UNFORMATTED') return <Status tone="warn">포맷 안 됨</Status>
  switch (s.status) {
    case 'USB_CONNECTED':
      return <Status tone="ok">사용 중</Status>
    case 'USB_NOTUSED':
      return <Status tone="idle">사용하지 않음</Status>
    case 'USB_REMOVED':
      return <Status tone="idle">제거됨</Status>
    default:
      return <Status tone="idle">{s.status ?? '확인 중'}</Status>
  }
}

function Meter({ total, free }: { total: number | null; free: number | null }) {
  if (total == null || free == null || total <= 0) return null
  const used = Math.max(0, total - free)
  const pct = Math.min(100, (used / total) * 100)
  const full = pct >= 90
  return (
    <div className="usb-meter">
      <div className="usb-meter-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="사용량">
        <span className={`usb-meter-fill ${full ? 'is-full' : ''}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="usb-meter-text num">
        <span>
          {formatBytes(used)} 사용 · {Math.round(pct)}%
        </span>
        <span>{full ? <Status tone="bad">거의 가득 · {formatBytes(free)} 남음</Status> : `${formatBytes(free)} 남음 / ${formatBytes(total)}`}</span>
      </div>
    </div>
  )
}

type Danger =
  | { kind: 'umount'; dev: UsbDevice }
  | { kind: 'format'; dev: UsbDevice; part: UsbStorage }
  | { kind: 'delete'; dev: UsbDevice; part: UsbStorage }
  | { kind: 'create'; dev: UsbDevice; part: UsbStorage }

export default function Devices() {
  const event = useRpc<number>('usb/event/count', undefined, { refetchInterval: 5_000 })
  const usb = useRpc<UsbInfo>('usb/show')
  const svc = useRpc<ServiceStatus[]>('usb/service/status', undefined, { refetchInterval: 10_000 })
  const fs = useRpc<string[]>('partition/supported_fs')
  const invalidate = useInvalidate()
  const lastEvent = useRef<number | undefined>(undefined)
  const [danger, setDanger] = useState<Danger | null>(null)

  useEffect(() => {
    if (event.data === undefined) return
    if (lastEvent.current !== undefined && lastEvent.current !== event.data) invalidate('usb/show', 'usb/mount/list', 'usb/service/status')
    lastEvent.current = event.data
  }, [event.data, invalidate])

  const mount = async (dev: UsbDevice) => {
    try {
      await rpc('usb/mount', dev.devname)
      toast(`${dev.manufacturer ?? dev.devname} 을(를) 다시 사용합니다.`)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      await invalidate('usb/show', 'usb/mount/list', 'usb/service/status')
    }
  }

  const devices = usb.data?.device_list ?? []

  return (
    <Page
      title="USB 장치"
      description="공유기에 꽂힌 USB 디스크와 장치입니다. 디스크를 뽑기 전에는 ‘제거’를 눌러 안전하게 멈추세요."
      actions={
        <Button size="s" onClick={() => invalidate('usb/show', 'usb/mount/list', 'usb/service/status')}>
          지금 갱신
        </Button>
      }
    >
      <Section title="장치" flush>
        {usb.isLoading ? (
          <Skeleton rows={5} />
        ) : usb.isError ? (
          <ErrorNotice error={usb.error} onRetry={() => usb.refetch()} />
        ) : devices.length === 0 ? (
          <Empty title="꽂힌 USB 장치가 없습니다.">공유기 USB 포트에 디스크나 프린터를 꽂으면 여기에 나타납니다.</Empty>
        ) : (
          devices.map((dev) => (
            <DeviceCard
              key={dev.devname}
              dev={dev}
              fsSupported={fs.data ?? []}
              onMount={() => mount(dev)}
              onDanger={setDanger}
            />
          ))
        )}
      </Section>

      <Section title="USB 서비스 상태" description="USB 디스크를 쓰는 서비스가 지금 돌고 있는지 보여 줍니다." flush>
        {svc.isLoading ? (
          <Skeleton rows={2} />
        ) : svc.isError ? (
          <ErrorNotice error={svc.error} onRetry={() => svc.refetch()} />
        ) : (
          <div className="usb-svc-grid">
            {(svc.data ?? []).map((s) => (
              <div key={s.service} className="usb-svc">
                <span className="usb-svc-name">{serviceLabel[s.service] ?? s.service}</span>
                <ServiceStatusMark status={s.status} />
              </div>
            ))}
          </div>
        )}
      </Section>

      <DangerDialog
        danger={danger}
        fsSupported={fs.data ?? []}
        onClose={() => setDanger(null)}
        onDone={() => invalidate('usb/show', 'usb/mount/list', 'usb/service/status')}
      />
    </Page>
  )
}

function DeviceCard({
  dev,
  fsSupported,
  onMount,
  onDanger,
}: {
  dev: UsbDevice
  fsSupported: string[]
  onMount: () => void
  onDanger: (d: Danger) => void
}) {
  const parts = dev.storage ?? []
  const realParts = parts.filter((p) => !isFree(p))
  const anyMounted = parts.some((p) => p.status === 'USB_CONNECTED' && !isFree(p))
  const mbrFull = dev.part_table === 'msdos' && realParts.length >= MBR_MAX_PARTS
  return (
    <article className="usb-device">
      <header className="usb-device-head">
        <div className="usb-device-title">
          <span className="usb-device-name">{dev.manufacturer || dev.devname}</span>
          <Tag tone="red">{typeLabel[dev.type] ?? dev.type}</Tag>
          <span className="usb-device-meta num">
            슬롯 {dev.slotid} · {dev.devname}
            {dev.part_table ? ` · ${dev.part_table === 'msdos' ? 'MBR' : dev.part_table.toUpperCase()}` : ''}
          </span>
        </div>
        {dev.type === 'storage' && (
          <div className="vu-actions">
            {anyMounted ? (
              <Button size="s" onClick={() => onDanger({ kind: 'umount', dev })}>
                제거
              </Button>
            ) : (
              <Button size="s" tone="primary" onClick={onMount}>
                사용
              </Button>
            )}
          </div>
        )}
      </header>
      {dev.type === 'printer' && dev.printer && (
        <div className="usb-part">
          <div className="usb-part-name">
            <strong>프린터</strong>
            <span>{dev.printer.status ?? ''}</span>
          </div>
          <span className="vu-muted num">
            {dev.printer.maxspoolsize != null ? `인쇄 대기 공간 ${dev.printer.maxspoolsize}MB` : ''}
          </span>
          <span />
        </div>
      )}
      {parts.map((p, i) => {
        const free = isFree(p)
        const freeBytes = p.totalsize_numeric ?? parseSize(p.totalsize) ?? 0
        const canCreate = free && freeBytes >= MIN_PART && !mbrFull && fsSupported.length > 0
        return (
          <div key={`${p.devname}-${i}`} className="usb-part">
            <div className="usb-part-name">
              <strong>{free ? '빈 영역' : p.mountpath || p.devname}</strong>
              <span className="num">
                {free ? p.totalsize : `${p.devname} · ${p.filesystem ?? ''}`}
              </span>
              {partStatus(p)}
            </div>
            {free ? (
              <span className="vu-muted">
                {canCreate
                  ? <><Term k="partition">파티션</Term>을 만들어 쓸 수 있는 공간입니다.</>
                  : mbrFull
                    ? 'MBR 디스크는 파티션을 4개까지만 만들 수 있습니다.'
                    : '파티션을 만들기에는 너무 작습니다 (최소 500MB).'}
              </span>
            ) : isMounted(p) ? (
              <Meter total={parseSize(p.totalsize)} free={parseSize(p.freesize)} />
            ) : (
              <span className="vu-muted">{p.totalsize ?? ''}</span>
            )}
            <div className="vu-row-actions">
              {free ? (
                canCreate && (
                  <Button size="s" onClick={() => onDanger({ kind: 'create', dev, part: p })}>
                    파티션 만들기
                  </Button>
                )
              ) : (
                <>
                  {fsSupported.length > 0 && (
                    <Button size="s" tone="ghost" className="danger-text" onClick={() => onDanger({ kind: 'format', dev, part: p })}>
                      포맷
                    </Button>
                  )}
                  <Button size="s" tone="ghost" className="danger-text" onClick={() => onDanger({ kind: 'delete', dev, part: p })}>
                    파티션 삭제
                  </Button>
                </>
              )}
            </div>
          </div>
        )
      })}
    </article>
  )
}

function DangerDialog({
  danger,
  fsSupported,
  onClose,
  onDone,
}: {
  danger: Danger | null
  fsSupported: string[]
  onClose: () => void
  onDone: () => void
}) {
  const [typed, setTyped] = useState('')
  const [fsType, setFsType] = useState('')
  const [sizeMb, setSizeMb] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const freeBytes = danger?.kind === 'create' ? danger.part.totalsize_numeric ?? parseSize(danger.part.totalsize) ?? 0 : 0
  const maxMb = Math.floor(freeBytes / (1024 * 1024))

  useEffect(() => {
    setTyped('')
    setErr(null)
    setFsType(fsSupported.includes('EXFAT') ? 'EXFAT' : fsSupported[0] ?? '')
    setSizeMb(maxMb ? String(maxMb) : '')
  }, [danger, fsSupported, maxMb])

  if (!danger) return <Dialog open={false} onClose={onClose} title="" actions={null}>{null}</Dialog>

  const destructive = danger.kind !== 'umount'
  const target = danger.kind === 'umount' ? danger.dev.devname : danger.kind === 'create' ? danger.dev.devname : danger.part.devname
  const confirmed = !destructive || typed.trim() === target

  const title = {
    umount: 'USB 디스크를 제거할까요?',
    format: `${danger.kind !== 'umount' && danger.kind !== 'create' ? danger.part.mountpath || danger.part.devname : ''} 을(를) 포맷할까요?`,
    delete: '파티션을 삭제할까요?',
    create: '파티션을 만들고 포맷할까요?',
  }[danger.kind]

  const run = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (danger.kind === 'umount') {
        await rpc('usb/umount', danger.dev.devname)
        toast('디스크 사용을 멈췄습니다. 이제 안전하게 뽑을 수 있습니다.')
      } else if (danger.kind === 'delete') {
        await rpc('partition/del', danger.part.devname)
        toast(`${danger.part.devname} 파티션을 삭제했습니다.`)
      } else if (danger.kind === 'format') {
        const m = FS_FORMAT[fsType]
        if (!m) throw new Error('고른 파일 시스템으로는 포맷할 수 없습니다.')
        await rpc(m, danger.part.devname)
        toast(`${danger.part.devname} 을(를) ${fsType} 로 포맷했습니다.`)
      } else {
        const mb = parseInt(sizeMb, 10)
        if (!Number.isFinite(mb) || mb < 500 || mb > maxMb) throw new Error(`크기는 500MB 에서 ${maxMb.toLocaleString('ko-KR')}MB 사이로 입력하세요.`)
        const m = FS_FORMAT[fsType]
        if (!m) throw new Error('고른 파일 시스템으로는 포맷할 수 없습니다.')
        const dev = await rpc<string>('partition/add', {
          devname: danger.dev.devname,
          startsector: danger.part.startsector,
          size: mb === maxMb ? freeBytes : mb * 1024 * 1024,
        })
        if (typeof dev !== 'string' || !/\d$/.test(dev)) throw new Error('파티션은 만들었지만 이름을 받지 못해 포맷하지 못했습니다. 목록을 새로 고친 뒤 그 파티션을 포맷하세요.')
        await rpc(m, dev)
        toast(`${dev} 파티션을 만들고 ${fsType} 로 포맷했습니다.`)
      }
      onDone()
      onClose()
    } catch (e) {
      setErr(e instanceof Error && !('code' in e) ? e.message : describeError(e))
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={busy ? () => {} : onClose}
      title={title}
      tone="danger"
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button tone="danger" busy={busy} disabled={!confirmed || ((danger.kind === 'format' || danger.kind === 'create') && !fsType)} onClick={run}>
            {danger.kind === 'umount' ? '제거' : danger.kind === 'delete' ? '삭제' : danger.kind === 'format' ? '포맷' : '만들고 포맷'}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {err && <Notice tone="bad" title={err} />}
        {danger.kind === 'umount' ? (
          <p>
            파일 공유·미디어 서버·토렌트가 이 디스크를 더 쓰지 못합니다. 지금 파일을 옮기는 중인 사람이 있으면 그 작업이 끊깁니다. 제거한 뒤에는
            디스크를 뽑아도 안전합니다.
          </p>
        ) : (
          <Notice tone="bad" title={danger.kind === 'create' ? '빈 영역에 새 파티션을 만들고 포맷합니다' : '이 파티션의 모든 파일이 지워집니다'}>
            {danger.kind === 'create'
              ? '다른 파티션의 파일은 그대로 남지만, 작업 중에는 디스크를 뽑지 마세요.'
              : '지운 파일은 되살릴 수 없습니다. 필요한 파일은 먼저 다른 곳에 옮겨 두세요. 이 파티션을 쓰는 파일 공유·미디어 서버도 멈춥니다.'}
          </Notice>
        )}
        {danger.kind === 'create' && (
          <Field label="크기" hint={`500MB ~ ${maxMb.toLocaleString('ko-KR')}MB${danger.dev.part_table === 'msdos' ? ' · MBR 디스크는 최대 2TB' : ''}`} htmlFor="part-size">
            <TextInput id="part-size" inputMode="numeric" className="num" suffix="MB" value={sizeMb} onChange={(e) => setSizeMb(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        {(danger.kind === 'format' || danger.kind === 'create') && (
          <Field label="파일 시스템" hint={fsHint[fsType]} htmlFor="part-fs">
            <Select
              id="part-fs"
              value={fsType}
              onChange={(e) => setFsType(e.target.value)}
              options={fsSupported.filter((f) => FS_FORMAT[f]).map((f) => ({ value: f, label: f }))}
            />
          </Field>
        )}
        {destructive && (
          <Field label={`확인하려면 ${target} 을(를) 입력하세요`} htmlFor="danger-typed">
            <TextInput id="danger-typed" className="mono" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
        )}
      </div>
    </Dialog>
  )
}
