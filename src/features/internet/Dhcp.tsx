import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ConfigForm, CrudList, DataTable, Page, useConfig, type Column } from '../../components/patterns'
import {
  Button,
  Checkbox,
  Drawer,
  Empty,
  ErrorNotice,
  Field,
  Notice,
  Section,
  Select,
  Skeleton,
  Status,
  Switch,
  Tag,
  TextInput,
} from '../../components/ui'
import { Icon } from '../../components/icons'
import { toast } from '../../components/toast'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import type { InterfaceInfo } from '../../api/types'
import { formatDuration, isValidIPv4, isValidMac, normalizeMac } from '../../lib/format'
import type { Path } from '../../lib/obj'
import { dhcpSetParams, type DhcpConfig } from './dhcpParams'
import { ipError, ipToInt, sameSubnet } from './shared'
import { Term } from '../../components/Term'
import './internet.css'
import { CONSOLE_HOST } from '../../lib/console'

export type { DhcpConfig }

interface Reserved {
  mac: string
  ip: string
  desc?: string
}

interface Lease {
  mac: string
  ip: string
  remaining: number
  desc?: string
}

interface DhcpStatus {
  ntag: string
  suspended: boolean
  suspended_reason: string
}

const RESERVED = 'dhcpd/reservedaddr/show'
const LEASES = 'dhcpd/lease/show'

const leaseOptions = [
  [60, '1분'],
  [600, '10분'],
  [1800, '30분'],
  [3600, '1시간'],
  [7200, '2시간'],
  [14400, '4시간'],
  [21600, '6시간'],
  [43200, '12시간'],
  [64800, '18시간'],
  [86400, '1일'],
  [172800, '2일'],
  [259200, '3일'],
  [604800, '7일'],
].map(([value, label]) => ({ value: value as number, label: label as string }))

function configErrors(d: DhcpConfig, lan: InterfaceInfo | undefined): Record<string, string> {
  const e: Record<string, string> = {}
  if (!d.enable) return e
  if (d.manual_range) {
    const a = ipError(d.min_ip, '시작 주소')
    const b = ipError(d.max_ip, '끝 주소')
    if (a) e.range = a
    else if (b) e.range = b
    else if (ipToInt(d.min_ip) > ipToInt(d.max_ip)) e.range = '시작 주소가 끝 주소보다 큽니다.'
    else if (lan?.ip && !d.manual_mask && (!sameSubnet(d.min_ip, lan.ip, lan.mask) || !sameSubnet(d.max_ip, lan.ip, lan.mask)))
      e.range = `범위가 내부 네트워크(${lan.ip}/${lan.mask}) 밖에 있습니다.`
  }
  if (d.manual_mask) {
    const m = ipError(d.mask, '서브넷 마스크')
    if (m) e.mask = m
  }
  if (d.manual_gateway) {
    const g = ipError(d.gateway, '게이트웨이 주소')
    if (g) e.gateway = g
  }
  if (d.manual_dns) {
    const a = ipError(d.dns[0], '기본 DNS')
    const b = ipError(d.dns[1], '보조 DNS', false)
    if (a || b) e.dns = (a ?? b)!
  }
  return e
}

function reserveErrors(d: Reserved, mode: 'create' | 'edit', list: Reserved[], lan: InterfaceInfo | undefined): string | null {
  if (mode === 'edit') return null
  if (!isValidMac(d.mac)) return 'MAC 주소 형식이 잘못되었습니다. 예: AA:BB:CC:DD:EE:FF'
  if (!isValidIPv4(d.ip)) return 'IP 주소 형식이 잘못되었습니다. 예: 192.168.0.44'
  const first = Number(d.ip.split('.')[0])
  if (first >= 224 && first <= 239) return '멀티캐스트 주소는 등록할 수 없습니다.'
  if (lan?.ip && lan.mask && !sameSubnet(d.ip, lan.ip, lan.mask)) return `내부 네트워크(${lan.ip}/${lan.mask}) 안의 주소를 입력하세요.`
  if (lan?.ip === d.ip) return '공유기 자신의 주소는 등록할 수 없습니다.'
  const mac = normalizeMac(d.mac)
  if (list.some((r) => r.mac.toUpperCase() === mac)) return '이미 등록된 MAC 주소입니다. 목록에서 그 항목을 고치거나 지운 뒤 추가하세요.'
  if (list.some((r) => r.ip === d.ip)) return '다른 기기에 이미 등록된 IP 주소입니다.'
  return null
}

function ReserveForm({
  draft,
  set,
  mode,
}: {
  draft: Reserved
  set: (path: Path, v: unknown) => void
  mode: 'create' | 'edit'
}) {
  return (
    <>
      <Field label="이름" hint="목록에서 알아보기 위한 설명입니다.">
        <TextInput value={draft.desc ?? ''} maxLength={64} onChange={(e) => set('desc', e.target.value)} placeholder="예: 거실 에어컨" />
      </Field>
      <Field label={<Term k="mac" />} hint={mode === 'edit' ? '주소를 바꾸려면 지우고 다시 추가하세요.' : undefined}>
        <TextInput className="mono" value={draft.mac} disabled={mode === 'edit'} placeholder="00:00:00:00:00:00" onChange={(e) => set('mac', e.target.value.trim())} />
      </Field>
      <Field label={<>고정할 <Term k="ip" /></>}>
        <TextInput className="num" inputMode="decimal" value={draft.ip} disabled={mode === 'edit'} onChange={(e) => set('ip', e.target.value.trim())} />
      </Field>
    </>
  )
}

function addParams(d: Reserved) {
  const item: Record<string, string> = { ntag: 'lan', mac: normalizeMac(d.mac), ip: d.ip }
  if (d.desc?.trim()) item.desc = d.desc.trim()
  return [item]
}

/** 임대 목록이나 다른 화면에서 넘어온 값으로 고정 할당을 추가하는 서랍 */
function QuickReserve({
  initial,
  onClose,
  list,
  lan,
}: {
  initial: Reserved | null
  onClose: () => void
  list: Reserved[]
  lan: InterfaceInfo | undefined
}) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Reserved | null>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setDraft(initial)
    setError(null)
  }, [initial])

  const submit = async () => {
    if (!draft) return
    const v = reserveErrors(draft, 'create', list, lan)
    if (v) {
      setError(v)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await rpc('dhcpd/reservedaddr/add', addParams(draft))
      await qc.invalidateQueries({ queryKey: ['rpc', RESERVED] })
      toast('고정 할당을 추가했습니다.')
      onClose()
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={initial !== null}
      onClose={onClose}
      title="고정 할당 추가"
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button tone="primary" busy={busy} onClick={submit}>
            추가
          </Button>
        </>
      }
    >
      {draft && (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          {error && <Notice tone="bad" title={error} />}
          <ReserveForm draft={draft} mode="create" set={(p, v) => setDraft((d) => (d ? { ...d, [p as string]: v } : d))} />
          <button type="submit" hidden />
        </form>
      )}
    </Drawer>
  )
}

function ManualField({
  label,
  manual,
  onManual,
  error,
  hint,
  children,
}: {
  label: ReactNode
  manual: boolean
  onManual: (v: boolean) => void
  error?: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <Field label={label} inline error={manual ? error : undefined} hint={manual ? hint : '공유기가 내부 네트워크 설정에 맞춰 자동으로 정합니다.'}>
      <div className="form-stack">
        <Checkbox checked={manual} onChange={onManual} label="직접 지정" />
        <div className="inet-sub">{children}</div>
      </div>
    </Field>
  )
}

export default function Dhcp() {
  const [params, setParams] = useSearchParams()
  const lan = useRpc<InterfaceInfo>('network/interface/lan/info')
  const status = useRpc<DhcpStatus>('dhcpd/status', 'lan')
  const reserved = useRpc<Reserved[]>(RESERVED, 'lan')
  const leases = useRpc<Lease[]>(LEASES, 'lan', { refetchInterval: 30_000 })
  const qc = useQueryClient()

  const cfg = useConfig<DhcpConfig>('dhcpd/config/get', {
    readParams: 'lan',
    writeMethod: 'dhcpd/config/set',
    invalidate: ['dhcpd/status', LEASES, 'system/info'],
    successMessage: 'DHCP 서버 설정을 저장했습니다.',
    toParams: (d) => {
      const first = Object.values(configErrors(d, lan.data))[0]
      if (first) throw new Error(first)
      return dhcpSetParams(d)
    },
  })

  const [quick, setQuick] = useState<Reserved | null>(null)
  const reserveParam = params.get('reserve')
  useEffect(() => {
    if (!reserveParam) return
    setQuick({ mac: normalizeMac(reserveParam), ip: params.get('ip') ?? '', desc: params.get('name') ?? '' })
  }, [reserveParam, params])

  const closeQuick = () => {
    setQuick(null)
    if (reserveParam) {
      const next = new URLSearchParams(params)
      next.delete('reserve')
      next.delete('ip')
      next.delete('name')
      setParams(next, { replace: true })
    }
  }

  const reservedMacs = useMemo(() => new Set((reserved.data ?? []).map((r) => r.mac.toUpperCase())), [reserved.data])

  const reservedCols: Column<Reserved>[] = [
    { key: 'desc', header: '이름', sort: (r) => r.desc ?? '', render: (r) => <span className="cell-main">{r.desc || '이름 없음'}</span> },
    { key: 'ip', header: <Term k="ip" />, sort: (r) => ipToInt(r.ip), render: (r) => <span className="num">{r.ip}</span> },
    { key: 'mac', header: <Term k="mac" />, render: (r) => <span className="mono">{r.mac}</span> },
  ]

  const leaseCols: Column<Lease>[] = [
    { key: 'desc', header: '이름', sort: (r) => r.desc ?? '', render: (r) => <span className="cell-main">{r.desc || '이름 없음'}</span> },
    { key: 'ip', header: <Term k="ip" />, sort: (r) => ipToInt(r.ip), render: (r) => <span className="num">{r.ip}</span> },
    { key: 'mac', header: <Term k="mac" />, render: (r) => <span className="mono">{r.mac}</span> },
    {
      key: 'remaining',
      header: <Term k="lease">남은 대여 시간</Term>,
      sort: (r) => r.remaining,
      align: 'right',
      render: (r) => <span className="num">{formatDuration(r.remaining)}</span>,
    },
    {
      key: 'action',
      header: <span className="sr-only">고정 할당</span>,
      align: 'right',
      render: (r) =>
        reservedMacs.has(r.mac.toUpperCase()) ? (
          <Tag>고정됨</Tag>
        ) : (
          <Button size="s" onClick={() => setQuick({ mac: r.mac, ip: r.ip, desc: r.desc ?? '' })}>
            고정 할당
          </Button>
        ),
    },
  ]

  return (
    <Page title="DHCP 서버" description="집 안 기기에 IP 주소를 나눠 주는 기능입니다. 특정 기기에 늘 같은 주소를 주려면 고정 할당에 등록합니다.">
      {status.data?.suspended && (
        <Notice tone="bad" title="DHCP 서버가 멈춰 있습니다">
          {status.data.suspended_reason
            ? `공유기가 보고한 이유: ${status.data.suspended_reason}. `
            : ''}
          내부망에 다른 DHCP 서버(다른 공유기 등)가 있으면 멈춥니다. 그 장비의 DHCP 를 끄면 다시 동작합니다.
        </Notice>
      )}

      <Section title={<><Term k="dhcp" /> 서버 설정</>}>
        <ConfigForm
          cfg={cfg}
          confirm={(d, o) => {
            if (o.enable && !d.enable)
              return (
                <>
                  <p>
                    <strong>DHCP 서버를 끕니다.</strong> 새로 연결하거나 대여 시간이 끝난 기기는 주소를 받지 못해 인터넷이 끊깁니다.
                  </p>
                  <p>이 콘솔이 거치는 {CONSOLE_HOST}도 주소를 갱신할 때 끊길 수 있습니다. 내부망에 다른 DHCP 서버가 있을 때만 끄세요.</p>
                </>
              )
            const netChanged =
              d.min_ip !== o.min_ip ||
              d.max_ip !== o.max_ip ||
              d.mask !== o.mask ||
              d.gateway !== o.gateway ||
              d.manual_range !== o.manual_range ||
              d.manual_mask !== o.manual_mask ||
              d.manual_gateway !== o.manual_gateway
            if (netChanged)
              return (
                <>
                  <p>대여 범위·서브넷·게이트웨이를 바꾸면 기기들이 주소를 갱신할 때 새 값을 받습니다. 값이 틀리면 그 기기들의 인터넷이 끊깁니다.</p>
                  <p>이 콘솔이 거치는 {CONSOLE_HOST}가 영향을 받으면 콘솔 접속도 끊길 수 있습니다.</p>
                </>
              )
            return null
          }}
        >
          {(d, c) => {
            const errs = configErrors(d, lan.data)
            const leaseOpts = leaseOptions.some((o) => o.value === d.leasetime)
              ? leaseOptions
              : [{ value: d.leasetime, label: formatDuration(d.leasetime, 3) }, ...leaseOptions]
            return (
              <>
                <Field label="DHCP 서버" inline>
                  <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
                </Field>
                {d.enable && (
                  <>
                    <ManualField
                      label={<><Term k="ip" /> 대여 범위</>}
                      manual={d.manual_range}
                      onManual={(v) => c.set('manual_range', v)}
                      error={errs.range}
                    >
                      <div className="inet-row">
                        <TextInput
                          className="num"
                          inputMode="decimal"
                          aria-label="시작 주소"
                          value={d.min_ip}
                          disabled={!d.manual_range}
                          onChange={(e) => c.set('min_ip', e.target.value.trim())}
                        />
                        <span className="inet-sep">~</span>
                        <TextInput
                          className="num"
                          inputMode="decimal"
                          aria-label="끝 주소"
                          value={d.max_ip}
                          disabled={!d.manual_range}
                          onChange={(e) => c.set('max_ip', e.target.value.trim())}
                        />
                      </div>
                    </ManualField>
                    <ManualField label={<Term k="subnet" />} manual={d.manual_mask} onManual={(v) => c.set('manual_mask', v)} error={errs.mask}>
                      <TextInput className="num" inputMode="decimal" value={d.mask} disabled={!d.manual_mask} onChange={(e) => c.set('mask', e.target.value.trim())} />
                    </ManualField>
                    <ManualField label={<Term k="gateway">게이트웨이 주소</Term>} manual={d.manual_gateway} onManual={(v) => c.set('manual_gateway', v)} error={errs.gateway}>
                      <TextInput className="num" inputMode="decimal" value={d.gateway} disabled={!d.manual_gateway} onChange={(e) => c.set('gateway', e.target.value.trim())} />
                    </ManualField>
                    <ManualField
                      label={<>기기에 알려줄 <Term k="dns" /></>}
                      manual={d.manual_dns}
                      onManual={(v) => c.set('manual_dns', v)}
                      error={errs.dns}
                      hint="보조 DNS 는 비워 둘 수 있습니다."
                    >
                      <div className="inet-row">
                        <TextInput
                          className="num"
                          inputMode="decimal"
                          aria-label="기본 DNS"
                          value={d.dns[0] ?? ''}
                          disabled={!d.manual_dns}
                          onChange={(e) => c.set(['dns', 0], e.target.value.trim())}
                        />
                        <TextInput
                          className="num"
                          inputMode="decimal"
                          aria-label="보조 DNS"
                          value={d.dns[1] ?? ''}
                          disabled={!d.manual_dns}
                          onChange={(e) => c.set(['dns', 1], e.target.value.trim())}
                        />
                      </div>
                    </ManualField>
                    <Field label={<Term k="lease">IP 주소 대여 시간</Term>} inline hint="기기가 받은 주소를 다시 확인하는 주기입니다.">
                      <Select value={d.leasetime} options={leaseOpts} onChange={(e) => c.set('leasetime', Number(e.target.value))} />
                    </Field>
                    <Field label="DNS 서픽스" inline hint="기기 이름 뒤에 붙일 도메인입니다. 보통 비워 둡니다.">
                      <TextInput value={d.dns_suffix ?? ''} placeholder="예: home.lan" onChange={(e) => c.set('dns_suffix', e.target.value.trim())} />
                    </Field>
                  </>
                )}
              </>
            )
          }}
        </ConfigForm>
      </Section>

      <Section title={<Term k="reservation" />} description="등록한 기기는 늘 같은 IP 주소를 받습니다.">
        <CrudList<Reserved, Reserved>
          rows={reserved.data}
          loading={reserved.isLoading}
          error={reserved.error}
          onRetry={() => reserved.refetch()}
          columns={reservedCols}
          rowKey={(r) => r.mac}
          itemLabel={(r) => `${r.desc || r.mac} (${r.ip})`}
          addLabel="고정 할당 추가"
          prefillParam="new"
          newDraft={() => ({ mac: '', ip: '', desc: '' })}
          toDraft={(r) => ({ ...r, desc: r.desc ?? '' })}
          renderForm={(draft, set, mode) => <ReserveForm draft={draft} set={set} mode={mode} />}
          validate={(d) => {
            const list = reserved.data ?? []
            const existing = list.some((r) => r.mac.toUpperCase() === normalizeMac(d.mac) && r.ip === d.ip)
            return reserveErrors(d, existing ? 'edit' : 'create', list, lan.data)
          }}
          onCreate={async (d) => {
            await rpc('dhcpd/reservedaddr/add', addParams(d))
            await qc.invalidateQueries({ queryKey: ['rpc', RESERVED] })
          }}
          onUpdate={async (d) => {
            await rpc('dhcpd/reservedaddr/add', addParams(d))
            await qc.invalidateQueries({ queryKey: ['rpc', RESERVED] })
          }}
          onDelete={async (rows) => {
            await rpc('dhcpd/reservedaddr/del', { ntag: 'lan', mac: rows.map((r) => r.mac) })
            await qc.invalidateQueries({ queryKey: ['rpc', RESERVED] })
          }}
          empty={<Empty title="고정 할당한 기기가 없습니다.">아래 현재 대여 목록에서 "고정 할당"을 누르거나 위의 추가 버튼으로 등록하세요.</Empty>}
        />
      </Section>

      <Section
        title="현재 대여 목록"
        description="DHCP 서버에서 주소를 받아 간 기기입니다. 30초마다 갱신합니다."
        actions={
          <Button size="s" onClick={() => leases.refetch()} busy={leases.isFetching && !leases.isLoading}>
            <Icon name="refresh" />
            지금 갱신
          </Button>
        }
      >
        {leases.isLoading ? (
          <Skeleton rows={6} />
        ) : leases.isError ? (
          <ErrorNotice error={leases.error} onRetry={() => leases.refetch()} />
        ) : (
          <>
            <p className="inet-count">
              <Status tone="info">{leases.data?.length ?? 0}대에 주소 대여 중</Status>
            </p>
            <DataTable
              rows={leases.data ?? []}
              columns={leaseCols}
              rowKey={(r) => r.mac}
              initialSort={{ key: 'ip', dir: 'asc' }}
              empty={<Empty title="주소를 받아 간 기기가 없습니다.">기기가 공유기에 연결해 주소를 받으면 여기에 나타납니다.</Empty>}
            />
          </>
        )}
      </Section>

      <QuickReserve initial={quick} onClose={closeQuick} list={reserved.data ?? []} lan={lan.data} />
    </Page>
  )
}
