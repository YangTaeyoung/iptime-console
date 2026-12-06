import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import type { PortLinkStatus } from '../../api/types'
import { ActionButton, DataTable, Page } from '../../components/patterns'
import { Button, Dialog, ErrorNotice, Field, Section, Select, Skeleton, Status, Switch } from '../../components/ui'
import { toast } from '../../components/toast'
import { formatBytes, formatNumber, linkLabel } from '../../lib/format'
import './routing.css'
import { Term } from '../../components/Term'
import { CONSOLE_HOST } from '../../lib/console'

type PortType = 'wan' | 'lan'

interface PortLinkInfo {
  type: PortType
  port: number
  supported: string[]
}

interface PortLinkConfig {
  type: PortType
  port: number
  link: string
}

interface PortCounters {
  packet: number
  byte: number
  bcast?: number
  mcast?: number
  error?: number
  drop?: number
  crc?: number
  frag?: number
  pause?: number
  coll?: number
}

interface PortStat {
  type: PortType
  port: number
  rx: PortCounters
  tx: PortCounters
}

const key = (p: { type: string; port: number }) => `${p.type}${p.port}`
const portName = (p: { type: string; port: number }) => (p.type === 'wan' ? 'WAN' : `LAN ${p.port}`)

function linkOptionLabel(v: string): string {
  if (v === 'auto') return '자동'
  if (v === 'off') return '포트 끄기'
  return `수동 · ${linkLabel(v)}`
}

function PortCell({
  info,
  config,
  status,
}: {
  info: PortLinkInfo
  config?: PortLinkConfig
  status?: PortLinkStatus
}) {
  const qc = useQueryClient()
  const current = config?.link ?? 'auto'
  const [value, setValue] = useState(current)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => setValue(current), [current])

  const up = !!status?.link
  const options = ['auto', ...info.supported.filter((s) => s !== 'auto' && s !== 'off'), 'off']

  const apply = async () => {
    setBusy(true)
    try {
      await rpc('port/link/config', [{ type: info.type, port: info.port, link: value }])
      await qc.invalidateQueries({ queryKey: ['rpc', 'port/link/config'] })
      qc.invalidateQueries({ queryKey: ['rpc', 'port/link/status'] })
      toast(`${portName(info)} 포트 설정을 저장했습니다.`)
      setAsking(false)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`rt-port ${info.type === 'wan' ? 'rt-port-wan' : ''} ${up ? '' : 'rt-port-down'}`}>
      <div className="rt-port-head">
        <span className="rt-port-mark" aria-hidden />
        <span className="rt-port-name">{portName(info)}</span>
      </div>
      <div>
        <p className="rt-port-link num">{up ? linkLabel(status!.link) : '연결 없음'}</p>
        <Status tone={up ? 'ok' : 'idle'}>{up ? '연결됨' : '케이블 없음'}</Status>
      </div>
      <div className="rt-port-actions">
        <Select
          aria-label={`${portName(info)} 동작 방식`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          options={options.map((o) => ({ value: o, label: linkOptionLabel(o) }))}
        />
        <Button size="s" disabled={value === current} onClick={() => setAsking(true)}>
          적용
        </Button>
      </div>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`${portName(info)} 포트를 ${linkOptionLabel(value)}(으)로 바꿀까요?`}
        tone="danger"
        actions={
          <>
            <Button onClick={() => setAsking(false)}>취소</Button>
            <Button tone="danger" busy={busy} onClick={apply}>
              적용
            </Button>
          </>
        }
      >
        <p>
          적용하는 동안 이 포트의 연결이 잠깐 끊깁니다.
          {info.type === 'wan'
            ? ' WAN 포트가 끊기면 인터넷과 이 콘솔의 외부 접속 터널이 함께 끊깁니다.'
            : ` ${CONSOLE_HOST}가 이 포트에 꽂혀 있으면 이 콘솔도 끊깁니다.`}
        </p>
        {value === 'off' && <p className="rt-bad">포트를 끄면 다시 켤 때까지 이 포트로는 아무것도 통신하지 못합니다.</p>}
        {value !== 'auto' && value !== 'off' && (
          <p>상대 장비와 속도·이중 방식이 맞지 않으면 연결이 아예 안 될 수 있습니다.</p>
        )}
      </Dialog>
    </div>
  )
}

function errorCount(s: PortStat): number {
  return (s.rx.error ?? 0) + (s.rx.crc ?? 0) + (s.rx.frag ?? 0)
}

function Mirror() {
  const qc = useQueryClient()
  const on = useRpc<boolean>('switch/mirror/config')
  const port = useRpc<number>('switch/mirror/port')
  const [asking, setAsking] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  if (on.isLoading) return <Skeleton rows={2} />
  if (on.isError) return <ErrorNotice error={on.error} onRetry={() => on.refetch()} />
  const lan = port.data ?? '?'
  return (
    <>
      <Field
        label="포트 미러링"
        inline
        hint={`켜면 인터넷으로 오가는 모든 패킷을 LAN ${lan} 포트로 복사해 보냅니다. 패킷 분석 장비를 꽂을 때만 켜세요.`}
      >
        <Switch checked={!!on.data} onChange={(v) => setAsking(v)} label={on.data ? '켜짐' : '꺼짐'} />
      </Field>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking ? '포트 미러링을 켤까요?' : '포트 미러링을 끌까요?'}
        actions={
          <>
            <Button onClick={() => setAsking(null)}>취소</Button>
            <Button
              tone="primary"
              busy={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await rpc('switch/mirror/config', asking)
                  await qc.invalidateQueries({ queryKey: ['rpc', 'switch/mirror/config'] })
                  toast(asking ? '포트 미러링을 켰습니다.' : '포트 미러링을 껐습니다.')
                  setAsking(null)
                } catch (e) {
                  toast(describeError(e), 'bad')
                } finally {
                  setBusy(false)
                }
              }}
            >
              {asking ? '켜기' : '끄기'}
            </Button>
          </>
        }
      >
        {asking ? (
          <p>LAN {lan} 포트에 꽂힌 기기가 집 전체의 인터넷 트래픽을 볼 수 있게 됩니다. 분석이 끝나면 꼭 끄세요.</p>
        ) : (
          <p>LAN {lan} 포트가 평소처럼 일반 포트로 돌아갑니다.</p>
        )}
      </Dialog>
    </>
  )
}

export default function Ports() {
  const qc = useQueryClient()
  const info = useRpc<PortLinkInfo[]>('port/link/info')
  const config = useRpc<PortLinkConfig[]>('port/link/config')
  const status = useRpc<PortLinkStatus[]>('port/link/status', undefined, { refetchInterval: 10_000 })
  const stat = useRpc<PortStat[]>('port/stat/get', undefined, { refetchInterval: 10_000 })

  const loading = info.isLoading || config.isLoading
  const err = info.error ?? config.error

  return (
    <Page
      title="포트 설정"
      description="공유기 뒷면 유선 포트의 연결 상태와 속도를 보고, 포트마다 속도를 고정하거나 끌 수 있습니다."
    >
      <Section title="포트 상태와 속도" description={<>보통은 자동에 두세요. 특정 장비와 연결이 자꾸 끊길 때만 <Term k="linkSpeed">속도</Term>와 <Term k="duplex">이중 방식</Term>을 수동으로 고정합니다.</>} flush>
        {loading ? (
          <Skeleton rows={4} />
        ) : err ? (
          <ErrorNotice error={err} onRetry={() => (info.refetch(), config.refetch())} />
        ) : (
          <div className="rt-ports">
            {(info.data ?? []).map((p) => (
              <PortCell
                key={key(p)}
                info={p}
                config={config.data?.find((c) => key(c) === key(p))}
                status={status.data?.find((s) => key(s) === key(p))}
              />
            ))}
          </div>
        )}
      </Section>

      <Section
        title="포트별 누적 트래픽"
        description="공유기가 켜진 뒤(또는 마지막으로 지운 뒤) 쌓인 값입니다. 10초마다 새로 읽습니다."
        actions={
          <ActionButton
            label="통계 지우기"
            method="port/stat/clear"
            confirmTitle="포트 통계를 모두 0으로 지울까요?"
            confirmBody={<p>모든 포트의 누적 바이트·패킷·오류 수가 0부터 다시 쌓입니다. 대시보드의 처리량 그래프가 잠깐 비어 보일 수 있습니다.</p>}
            done="포트 통계를 지웠습니다."
            onDone={() => qc.invalidateQueries({ queryKey: ['rpc', 'port/stat/get'] })}
          />
        }
        flush
      >
        {stat.isLoading ? (
          <Skeleton rows={5} />
        ) : stat.isError ? (
          <ErrorNotice error={stat.error} onRetry={() => stat.refetch()} />
        ) : (
          <DataTable<PortStat>
            rows={stat.data ?? []}
            rowKey={key}
            dense
            columns={[
              { key: 'port', header: '포트', render: (s) => <span className="cell-main">{portName(s)}</span> },
              { key: 'rxb', header: '수신', align: 'right', sort: (s) => s.rx.byte, render: (s) => <span className="num">{formatBytes(s.rx.byte)}</span> },
              { key: 'txb', header: '송신', align: 'right', sort: (s) => s.tx.byte, render: (s) => <span className="num">{formatBytes(s.tx.byte)}</span> },
              { key: 'rxp', header: '수신 패킷', align: 'right', render: (s) => <span className="num">{formatNumber(s.rx.packet)}</span> },
              { key: 'txp', header: '송신 패킷', align: 'right', render: (s) => <span className="num">{formatNumber(s.tx.packet)}</span> },
              {
                key: 'err',
                header: '오류 (CRC 포함)',
                align: 'right',
                sort: errorCount,
                render: (s) => {
                  const n = errorCount(s)
                  return <span className={`num ${n > 0 ? 'rt-bad' : ''}`}>{formatNumber(n)}</span>
                },
              },
              {
                key: 'drop',
                header: '버림',
                align: 'right',
                render: (s) => <span className="num">{s.rx.drop == null ? '—' : formatNumber(s.rx.drop)}</span>,
              },
              {
                key: 'coll',
                header: '충돌',
                align: 'right',
                render: (s) => <span className="num">{formatNumber(s.tx.coll ?? 0)}</span>,
              },
            ]}
          />
        )}
      </Section>

      <Section title="포트 미러링">
        <Mirror />
      </Section>
    </Page>
  )
}
