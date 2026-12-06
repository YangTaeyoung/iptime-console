import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ActionButton, DataTable, Page, SaveBar, type Column } from '../../components/patterns'
import { Button, Empty, ErrorNotice, Field, KeyValue, Notice, Section, Skeleton, Status, Switch } from '../../components/ui'
import { Icon } from '../../components/icons'
import { toast } from '../../components/toast'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { formatNumber } from '../../lib/format'
import { Term } from '../../components/Term'
import './nat-dmz.css'

interface ConnRow {
  ip: string
  name: string
  tcp: number
  udp: number
  icmp: number
  unknown: number
}

interface ConnInfo {
  max: number
  connections: ConnRow[]
}

const total = (r: ConnRow) => r.tcp + r.udp + r.icmp + r.unknown
function NatSection() {
  const nat = useRpc<boolean>('nat/config')
  const [rebooting, setRebooting] = useState(false)
  if (nat.isLoading) return <Skeleton rows={2} />
  if (nat.isError) return <ErrorNotice error={nat.error} onRetry={() => nat.refetch()} />
  const on = nat.data === true
  if (rebooting)
    return (
      <Notice tone="warn" title="공유기가 재시작하고 있습니다">
        인터넷 공유 설정을 적용하려고 공유기가 다시 켜집니다. 1~2분 뒤 이 화면을 새로 고치세요.
      </Notice>
    )
  return (
    <KeyValue
      items={[
        {
          k: <>인터넷 공유(<Term k="nat" />)</>,
          v: (
            <div className="nd-line">
              <Status tone={on ? 'ok' : 'warn'}>{on ? '켜짐' : '꺼짐 — 공유기가 라우터로만 동작'}</Status>
              <ActionButton
                label={on ? '끄고 재시작' : '켜고 재시작'}
                tone="danger"
                method="nat/config"
                params={!on}
                confirmTitle={on ? '인터넷 공유를 끌까요?' : '인터넷 공유를 켤까요?'}
                confirmBody={
                  <>
                    <p>
                      <strong>공유기가 재시작합니다.</strong> 1~2분 동안 집 안 모든 기기의 인터넷과 무선이 끊기고, 이 콘솔 접속도 끊겼다가 다시 연결됩니다.
                    </p>
                    {on && (
                      <p>
                        인터넷 공유를 끄면 집 안 기기들이 공유기의 공인 IP 를 함께 쓰지 못해 <strong>인터넷이 안 됩니다.</strong> 관련된 기능(포트포워드
                        등)도 함께 꺼집니다. 상위에 다른 라우터가 있는 특수한 구성에서만 끄세요.
                      </p>
                    )}
                  </>
                }
                done="설정을 보냈습니다. 공유기가 재시작합니다."
                onDone={() => setRebooting(true)}
              />
            </div>
          ),
        },
      ]}
    />
  )
}

function UpnpSection() {
  const qc = useQueryClient()
  const upnp = useRpc<boolean>('upnp/config')
  const relay = useRpc<boolean>('upnp/relay')
  const [draft, setDraft] = useState<{ upnp: boolean; relay: boolean } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (upnp.data !== undefined && relay.data !== undefined) setDraft({ upnp: upnp.data, relay: relay.data })
  }, [upnp.data, relay.data])

  if (upnp.isLoading || relay.isLoading || !draft) {
    if (upnp.isError || relay.isError)
      return (
        <ErrorNotice
          error={upnp.error ?? relay.error}
          onRetry={() => {
            upnp.refetch()
            relay.refetch()
          }}
        />
      )
    return <Skeleton rows={2} />
  }

  const dirty = draft.upnp !== upnp.data || draft.relay !== relay.data

  const save = async () => {
    setSaving(true)
    try {
      if (draft.upnp !== upnp.data) await rpc('upnp/config', draft.upnp)
      if (draft.relay !== relay.data) await rpc('upnp/relay', draft.relay)
      await Promise.all(['upnp/config', 'upnp/relay', 'portforward/get'].map((m) => qc.invalidateQueries({ queryKey: ['rpc', m] })))
      toast('UPnP 설정을 저장했습니다.')
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="config-form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Field label={<Term k="upnp" />} inline hint="게임기·화상회의 프로그램처럼 UPnP 를 지원하는 기기가 필요한 포트를 스스로 엽니다. 편하지만 기기가 마음대로 포트를 열 수 있습니다.">
        <Switch checked={draft.upnp} onChange={(v) => setDraft({ ...draft, upnp: v })} label={draft.upnp ? '켜짐' : '꺼짐'} />
      </Field>
      <Field label="포트포워드 UPnP 릴레이" inline hint="포트포워드 규칙을 UPnP 로 상위 장비에 전달하는 기능입니다. 잘 모르면 그대로 둡니다.">
        <Switch checked={draft.relay} onChange={(v) => setDraft({ ...draft, relay: v })} label={draft.relay ? '켜짐' : '꺼짐'} />
      </Field>
      <SaveBar dirty={dirty} saving={saving} onReset={() => setDraft({ upnp: upnp.data!, relay: relay.data! })} />
    </form>
  )
}

function Connections() {
  const conn = useRpc<ConnInfo>('conn/info', undefined, { refetchInterval: 10_000 })
  if (conn.isLoading) return <Skeleton rows={6} />
  if (conn.isError) return <ErrorNotice error={conn.error} onRetry={() => conn.refetch()} />
  const rows = conn.data?.connections ?? []
  const sum = rows.reduce((a, r) => a + total(r), 0)
  const max = conn.data?.max ?? 0
  const ratio = max > 0 ? sum / max : 0
  const tone = ratio >= 0.9 ? 'is-bad' : ratio >= 0.7 ? 'is-warn' : ''
  const cols: Column<ConnRow>[] = [
    {
      key: 'name',
      header: '기기',
      sort: (r) => r.name || r.ip,
      render: (r) => (
        <>
          <span className="cell-main">{r.ip === 'CPU' ? '공유기 자신' : r.name || '이름 없음'}</span>
          {r.ip !== 'CPU' && <span className="cell-sub num">{r.ip}</span>}
        </>
      ),
    },
    { key: 'tcp', header: 'TCP', align: 'right', sort: (r) => r.tcp, render: (r) => <span className="num">{formatNumber(r.tcp)}</span> },
    { key: 'udp', header: 'UDP', align: 'right', sort: (r) => r.udp, render: (r) => <span className="num">{formatNumber(r.udp)}</span> },
    { key: 'icmp', header: 'ICMP', align: 'right', sort: (r) => r.icmp, render: (r) => <span className="num">{formatNumber(r.icmp)}</span> },
    { key: 'unknown', header: '기타', align: 'right', sort: (r) => r.unknown, render: (r) => <span className="num">{formatNumber(r.unknown)}</span> },
    { key: 'total', header: '합계', align: 'right', sort: total, render: (r) => <span className="num cell-main">{formatNumber(total(r))}</span> },
  ]
  return (
    <>
      <div className="nd-meter">
        <div className="nd-meter-label">
          <span>전체 연결</span>
          <span className="num">
            {formatNumber(sum)} / {formatNumber(max)}
          </span>
        </div>
        <div
          className="nd-meter-track"
          role="meter"
          aria-label="전체 연결 수"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={sum}
        >
          <div className={`nd-meter-fill ${tone}`} style={{ width: `${Math.min(100, Math.max(ratio * 100, sum > 0 ? 0.5 : 0))}%` }} />
        </div>
      </div>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(r) => r.ip}
        dense
        initialSort={{ key: 'total', dir: 'desc' }}
        empty={<Empty title="열린 연결이 없습니다.">기기가 인터넷을 쓰기 시작하면 여기에 나타납니다.</Empty>}
      />
    </>
  )
}

export default function Nat() {
  const qc = useQueryClient()
  return (
    <Page
      title="NAT · UPnP"
      description="공유기가 인터넷 주소 하나를 집 안 기기들과 나눠 쓰는 방식과, 기기가 스스로 포트를 여는 UPnP 를 다룹니다."
      actions={
        <Button size="s" onClick={() => qc.invalidateQueries({ queryKey: ['rpc'] })}>
          <Icon name="refresh" />
          지금 갱신
        </Button>
      }
    >
      <Section title="인터넷 공유">
        <NatSection />
      </Section>
      <Section title="UPnP">
        <UpnpSection />
      </Section>
      <Section title="기기별 연결 수" description="공유기가 지금 추적하는 연결(세션) 수입니다. 10초마다 갱신합니다. 한 기기가 유난히 많으면 그 기기를 확인해 보세요.">
        <Connections />
      </Section>
    </Page>
  )
}
