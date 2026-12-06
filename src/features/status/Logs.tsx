import { useMemo, useState } from 'react'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import type { SyslogEntry } from '../../api/types'
import { ActionButton, DataTable, Page, type Column } from '../../components/patterns'
import { Button, Empty, ErrorNotice, Section, Select, Skeleton, Status, TextInput } from '../../components/ui'
import { Term } from '../../components/Term'
import { Icon } from '../../components/icons'
import { kindMeta, nameMacs, parseEvent, type EventKind, type ParsedEvent } from '../dashboard/events'
import { logPageParams } from '../dashboard/logs'
import { macKey, useMeshNodes, useStationList } from './shared'
import './status.css'

const PAGE = 100
const KEY = ['rpc', 'syslog/show', 'pages'] as const

interface Row extends ParsedEvent {
  raw: string
}

const kindOrder: EventKind[] = ['connect', 'disconnect', 'ip', 'deny', 'login', 'security', 'mesh', 'system']

function levelStatus(level: number) {
  if (level >= 3) return <Status tone="bad">경고</Status>
  if (level === 2) return <Status tone="warn">주의</Status>
  return <Status tone="idle">정보</Status>
}

function timeText(d: Date): string {
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

export default function Logs() {
  const qc = useQueryClient()
  const [kind, setKind] = useState<EventKind | 'all'>('all')
  const [query, setQuery] = useState('')
  const stations = useStationList(60_000)
  const { nodes } = useMeshNodes()

  const logs = useInfiniteQuery({
    queryKey: KEY,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => rpc<SyslogEntry[]>('syslog/show', logPageParams(PAGE, pageParam), signal),
    getNextPageParam: (last) => (last.length < PAGE ? undefined : Math.min(...last.map((e) => e.id))),
  })

  const nameByMac = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of stations.data ?? []) {
      const n = s.info.name?.trim()
      if (n) m.set(macKey(s.mac), n)
    }
    for (const n of nodes) m.set(n.mac, n.name)
    return m
  }, [stations.data, nodes])

  const all: Row[] = useMemo(() => {
    const seen = new Set<number>()
    const out: Row[] = []
    for (const page of logs.data?.pages ?? [])
      for (const e of page) {
        if (seen.has(e.id)) continue
        seen.add(e.id)
        const p = parseEvent(e)
        out.push({ ...p, text: nameMacs(p.text, (mac) => nameByMac.get(mac)), raw: e.message })
      }
    return out
  }, [logs.data, nameByMac])

  const q = query.trim().toLowerCase()
  const rows = all.filter((r) => (kind === 'all' || r.kind === kind) && (!q || r.text.toLowerCase().includes(q) || r.raw.toLowerCase().includes(q)))

  const columns: Column<Row>[] = [
    {
      key: 'time',
      header: '시각',
      width: '150px',
      render: (r) => <span className="num st-time">{timeText(r.time)}</span>,
    },
    {
      key: 'kind',
      header: '종류',
      width: '96px',
      render: (r) => (
        <span className="st-kind">
          <span className="st-kind-mark" style={{ background: kindMeta[r.kind].color }} aria-hidden />
          {kindMeta[r.kind].label}
        </span>
      ),
    },
    { key: 'level', header: '수준', width: '88px', render: (r) => levelStatus(r.level) },
    {
      key: 'msg',
      header: '내용',
      render: (r) => (
        <span className="st-msg" title={r.raw}>
          {r.text}
        </span>
      ),
    },
  ]

  const reload = () => qc.resetQueries({ queryKey: KEY })

  return (
    <Page
      title="시스템 로그"
      description={
        <>
          공유기가 남긴 <Term k="syslog">사건 기록</Term>입니다. 최근 것부터 {PAGE}건씩 불러옵니다.
        </>
      }
      actions={
        <>
          <Button onClick={reload}>
            <Icon name="refresh" />
            새로 고침
          </Button>
          <ActionButton
            label="전체 삭제"
            tone="danger"
            method="syslog/clear"
            confirmTitle="시스템 로그를 모두 삭제할까요?"
            confirmBody="공유기에 저장된 로그가 모두 지워지며 되돌릴 수 없습니다. 문제를 추적 중이라면 먼저 필요한 내용을 확인하세요."
            done="로그를 삭제했습니다."
            onDone={reload}
          />
        </>
      }
    >
      <Section flush>
        <div className="st-toolbar">
          <TextInput
            className="st-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="불러온 로그에서 검색"
            aria-label="로그 검색"
            suffix={<Icon name="search" />}
          />
          <Select
            aria-label="종류"
            value={kind}
            onChange={(e) => setKind(e.target.value as EventKind | 'all')}
            options={[{ value: 'all', label: '모든 종류' }, ...kindOrder.map((k) => ({ value: k, label: kindMeta[k].label }))]}
          />
          <span className="st-toolbar-end num">
            {all.length ? `불러온 ${all.length.toLocaleString('ko-KR')}건 중 ${rows.length.toLocaleString('ko-KR')}건` : ''}
          </span>
        </div>
        {logs.isLoading ? (
          <Skeleton rows={10} />
        ) : logs.isError && !all.length ? (
          <ErrorNotice error={logs.error} onRetry={() => logs.refetch()} />
        ) : (
          <>
            <DataTable
              rows={rows}
              columns={columns}
              rowKey={(r) => String(r.id)}
              dense
              empty={
                all.length ? (
                  <Empty title="조건에 맞는 로그가 없습니다.">
                    검색은 불러온 범위 안에서만 합니다. 더 보기로 이전 로그를 불러오거나 조건을 바꿔 보세요.
                  </Empty>
                ) : (
                  <Empty title="저장된 로그가 없습니다.">기기가 연결되거나 설정이 바뀌면 기록이 쌓입니다.</Empty>
                )
              }
            />
            {logs.hasNextPage && (
              <div className="st-more">
                <Button onClick={() => logs.fetchNextPage()} busy={logs.isFetchingNextPage}>
                  이전 {PAGE}건 더 보기
                </Button>
              </div>
            )}
            {logs.isError && all.length > 0 && (
              <div className="st-more">
                <ErrorNotice error={logs.error} onRetry={() => logs.fetchNextPage()} />
              </div>
            )}
          </>
        )}
      </Section>
    </Page>
  )
}
