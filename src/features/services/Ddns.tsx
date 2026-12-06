import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, Page, type Column } from '../../components/patterns'
import { Button, Empty, Field, Notice, Section, Select, Status, TextInput, type StatusTone } from '../../components/ui'
import { Term } from '../../components/Term'
import { toast } from '../../components/toast'
import { formatDateTime } from '../../lib/format'
import './services.css'

type DdnsType = 'iptime' | 'ipdisk' | 'ipdisk_router'

interface DdnsConfig {
  type: DdnsType
  host: string
  id: string
  wanname?: string
}

interface DdnsStatus {
  host: string
  status: string
  ip?: string
  last_updated?: number
  next_update?: number
  remaintime?: number
}

interface Draft {
  type: 'iptime' | 'ipdisk_router'
  name: string
  email: string
}

const suffix: Record<DdnsType, string> = {
  iptime: '.iptime.org',
  ipdisk: '.ipdisk.co.kr',
  ipdisk_router: '.ipdisk.co.kr',
}

const typeLabel: Record<DdnsType, string> = {
  iptime: 'ipTIME DDNS',
  ipdisk: 'ipDISK',
  ipdisk_router: 'ipDISK',
}

const statusText: Record<string, [StatusTone, string]> = {
  SUCCESS: ['ok', '정상 등록됨'],
  TRYING: ['info', '등록하는 중'],
  NOT_CONFIGURED: ['idle', '설정되지 않음'],
  CONN_FAIL: ['bad', 'DDNS 서버에 연결하지 못했습니다'],
  TOO_MANY_OR_FEW: ['bad', '이 이메일로 등록할 수 있는 개수를 넘었습니다'],
  BAD_AUTH: ['bad', '사용할 수 없는 이메일입니다'],
  PARAMETER_INVALID: ['bad', '입력값 오류입니다'],
  BLOCKED: ['bad', '펌웨어 업그레이드가 필요합니다'],
  DNS_ERROR: ['bad', 'DNS 오류입니다'],
  USER_IS_NOT_A_DONATOR: ['bad', '후원 회원 전용 기능입니다'],
  HOSTNAME_NOT_EXIST: ['bad', '등록되지 않은 호스트 이름입니다'],
  DOMAIN_NOT_SUPPORTED: ['bad', '지원하지 않는 도메인입니다'],
  NOT_YOURS: ['bad', '다른 사람이 쓰는 호스트 이름입니다'],
  HOSTNAME_IS_BLOCKED_BY_ABUSE: ['bad', '등록이 차단된 호스트 이름입니다'],
  UNKNOWN_ERROR: ['bad', '알 수 없는 오류입니다'],
  REBOOT: ['bad', '등록에 실패했습니다'],
}

const HOST_RE = /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function useDdnsStatus(host: string) {
  return useRpc<DdnsStatus>('ddns/status/get', host, {
    retry: false,
    refetchInterval: (q) => (q.state.data?.status === 'TRYING' ? 2000 : 60_000),
  })
}

function StatusCell({ host }: { host: string }) {
  const q = useDdnsStatus(host)
  if (q.isLoading) return <span className="cell-sub">확인 중…</span>
  if (q.isError) return <Status tone="warn">상태를 읽지 못했습니다</Status>
  const s = q.data
  const [tone, text] = statusText[s?.status ?? ''] ?? ['warn', s?.status ?? '—']
  return (
    <div>
      <Status tone={tone}>{text}</Status>
      {s?.status === 'SUCCESS' && s.ip && <span className="cell-sub num">{s.ip}</span>}
    </div>
  )
}

function UpdateTimes({ host }: { host: string }) {
  const q = useDdnsStatus(host)
  const s = q.data
  if (!s || s.status !== 'SUCCESS') return <span className="cell-sub">—</span>
  return (
    <div className="num">
      <span>{s.last_updated ? formatDateTime(s.last_updated) : '—'}</span>
      <span className="cell-sub">다음 갱신 {s.next_update ? formatDateTime(s.next_update) : '—'}</span>
    </div>
  )
}

function RenewButton({ host }: { host: string }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await rpc('ddns/status/clear', host)
      await rpc('ddns/update')
      await qc.invalidateQueries({ queryKey: ['rpc', 'ddns/status/get', host] })
      toast('갱신을 요청했습니다.')
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      size="s"
      busy={busy}
      onClick={(e) => {
        e.stopPropagation()
        run()
      }}
    >
      지금 갱신
    </Button>
  )
}

export default function Ddns() {
  const qc = useQueryClient()
  const list = useRpc<DdnsConfig[]>('ddns/config')

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['rpc', 'ddns/config'] })
    qc.invalidateQueries({ queryKey: ['rpc', 'ddns/status/get'] })
  }

  const columns: Column<DdnsConfig>[] = [
    {
      key: 'host',
      header: '호스트 이름',
      sort: (r) => r.host,
      render: (r) => (
        <div>
          <span className="cell-main mono">{r.host}</span>
          <span className="cell-sub">
            {typeLabel[r.type] ?? r.type} · {r.id}
          </span>
        </div>
      ),
    },
    { key: 'status', header: '상태', render: (r) => <StatusCell host={r.host} /> },
    { key: 'time', header: '최근 등록', render: (r) => <UpdateTimes host={r.host} /> },
    { key: 'act', header: '', align: 'right', render: (r) => <RenewButton host={r.host} /> },
  ]

  return (
    <Page
      title="DDNS"
      description={
        <>
          <Term k="ddns">DDNS</Term>는 <Term k="publicIp">외부 IP</Term>가 바뀌어도 늘 같은 이름(예: myhome.iptime.org)으로 집에 접속할 수 있게 합니다. 공유기가 바뀐 IP 를 자동으로 등록합니다.
        </>
      }
    >
      <Section title="등록한 주소">
        <CrudList<DdnsConfig, Draft>
          rows={list.data}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          columns={columns}
          rowKey={(r) => r.host}
          itemLabel={(r) => r.host}
          addLabel="주소 등록"
          empty={<Empty title="등록한 DDNS 주소가 없습니다.">주소 등록 버튼을 눌러 호스트 이름과 이메일을 넣으면 바로 등록됩니다.</Empty>}
          newDraft={() => ({ type: 'iptime', name: '', email: '' })}
          validate={(d) => {
            if (!HOST_RE.test(d.name.trim())) return '호스트 이름은 영문·숫자·하이픈으로 1~64자를 입력하세요.'
            if (!EMAIL_RE.test(d.email.trim())) return '올바른 이메일 주소를 입력하세요.'
            return null
          }}
          renderForm={(d, set) => (
            <>
              <Field label="서비스">
                <Select
                  value={d.type}
                  onChange={(e) => set('type', e.target.value)}
                  options={[
                    { value: 'iptime', label: 'ipTIME DDNS (iptime.org)' },
                    { value: 'ipdisk_router', label: 'ipDISK (ipdisk.co.kr)' },
                  ]}
                />
              </Field>
              <Field label="호스트 이름" hint="영문·숫자·하이픈, 1~64자">
                <div className="svc-host">
                  <TextInput value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="myhome" autoFocus />
                  <span className="svc-host-suffix">{suffix[d.type]}</span>
                </div>
              </Field>
              <Field label="이메일" hint="이 이메일로 등록한 호스트 이름만 관리할 수 있습니다.">
                <TextInput type="email" value={d.email} onChange={(e) => set('email', e.target.value)} placeholder="me@example.com" />
              </Field>
            </>
          )}
          onCreate={async (d) => {
            await rpc('ddns/config/add', { type: d.type, host: `${d.name.trim()}${suffix[d.type]}`, id: d.email.trim() })
            refresh()
          }}
          onDelete={async (rows) => {
            for (const r of rows) await rpc('ddns/config/del', r.host)
            refresh()
          }}
        />
      </Section>
      <Notice tone="info" title="외부에서 접속하려면">
        DDNS 이름은 집의 외부 IP 를 가리킬 뿐입니다. 밖에서 기기에 접속하려면 <Term k="portForward">포트포워드</Term>나 <Term k="vpn">VPN</Term> 도 함께 설정해야 합니다.
      </Notice>
    </Page>
  )
}
