import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useRpc } from '../../api/hooks'
import { admin } from '../../api/admin'
import { DataTable, Page, type Column } from '../../components/patterns'
import { Empty, ErrorNotice, Notice, Section, Segmented, Skeleton, Status, Tag } from '../../components/ui'
import { Term } from '../../components/Term'
import { bandLabel, rssiLabel, rssiTone } from '../../lib/format'
import { BarChart, LineChart, fmtPointTime, type Point } from './charts'
import { displayName, macKey, useLeases, useMeshNodes, useStationList } from './shared'
import './status.css'

const S_ID = 0

interface HistorydConfig {
  enable: boolean
  wan_speed?: number
}

interface HistorydStorage {
  storage_type: 'usb' | 'memory' | string
  duration: number
  usb_supported?: boolean
}

interface CountMax {
  agent_mac: string
  agent_name: string
  band: string
  timestamp: number
  count: number
}

interface CountPoint {
  c_timestamp: number
  timestamp: number
  count: number
}

interface RssiMin {
  station_mac: string
  timestamp: number
  rssi: number
  agent_mac: string
  agent_name: string
  band: string
}

interface RssiPoint {
  c_timestamp: number
  timestamp: number
  agent_mac: string
  agent_name: string
  band: string
  rssi: number
}

interface DiscMax {
  start: number
  station_mac: string
  agent_mac: string
  agent_name: string
  count: number
}

interface DiscPoint {
  start: number
  count: number
}

interface ConnState {
  agent_mac: string
  agent_name: string
  timestamp: number
  state: number
}

interface Period {
  key: string
  label: string
  duration: number
  resolution: number
}

const PERIODS: Period[] = [
  { key: 'day', label: '24시간', duration: 1, resolution: 300 },
  { key: 'week', label: '1주', duration: 7, resolution: 3600 },
  { key: 'week2', label: '2주', duration: 14, resolution: 7200 },
  { key: 'month', label: '1개월', duration: 31, resolution: 21600 },
  { key: 'month2', label: '2개월', duration: 62, resolution: 43200 },
]

const bandColor: Record<string, string> = {
  '2g': 'var(--series-2g)',
  '5g': 'var(--series-5g)',
  '5g2': 'var(--series-5g)',
  '6g': 'var(--series-6g)',
  '6g2': 'var(--series-6g)',
}
const bandTone: Record<string, 'yellow' | 'green' | 'blue'> = { '2g': 'yellow', '5g': 'green', '5g2': 'green', '6g': 'blue', '6g2': 'blue' }

function bandKey(b: string): string {
  return b.toLowerCase().replace(/^band/, '')
}

const slow = { staleTime: 10 * 60_000, retry: false, refetchOnWindowFocus: false } as const

/** 연결 이력 조회는 MCP 서버를 거친다. 서버가 한 번에 하나씩 보내고 결과를 잠시 저장한다. */
function useHistory<T>(method: string, params: unknown, opts: { staleTime?: number; retry?: boolean; refetchOnWindowFocus?: boolean; enabled?: boolean }) {
  return useQuery<T>({
    queryKey: ['history', method, params],
    queryFn: async () => (await admin<{ result: T }>('/history', { method: 'POST', body: JSON.stringify({ method, params }) })).result,
    ...opts,
    enabled: (opts.enabled ?? true) && params !== undefined,
  })
}

function useNames() {
  const stations = useStationList(false)
  const leases = useLeases()
  return useMemo(() => {
    const m = new Map<string, string>()
    for (const l of leases.data ?? []) if (l.desc) m.set(macKey(l.mac), l.desc)
    for (const s of stations.data ?? []) m.set(macKey(s.mac), displayName(s, m.get(macKey(s.mac))))
    return (mac: string) => m.get(macKey(mac)) ?? mac
  }, [stations.data, leases.data])
}

function Loading({ text }: { text: string }) {
  return (
    <div className="st-chart-wrap">
      <p className="cell-sub">{text}</p>
      <Skeleton rows={4} />
    </div>
  )
}

function CountSection({ period }: { period: Period }) {
  const { nameOf } = useMeshNodes()
  const nameMac = useNames()
  const max = useHistory<CountMax[]>('history/station/count/max', { s_id: S_ID, duration: period.duration }, slow)
  const [pick, setPick] = useState<{ agent: string; band: string } | null>(null)
  const [bar, setBar] = useState<number | undefined>(undefined)

  const rows = useMemo(
    () => [...(max.data ?? [])].sort((a, b) => a.agent_name.localeCompare(b.agent_name, 'ko') || a.band.localeCompare(b.band)),
    [max.data],
  )
  const sel = pick ?? (rows[0] ? { agent: rows[0].agent_mac, band: bandKey(rows[0].band) } : null)

  const chart = useHistory<CountPoint[]>(
    'history/station/count/chart',
    sel ? { s_id: S_ID, agent_mac: sel.agent, duration: period.duration, band: sel.band, resolution: period.resolution } : undefined,
    { ...slow, enabled: !!sel },
  )
  const list = useHistory<string[]>(
    'history/station/count/stalist',
    sel && bar !== undefined ? { s_id: S_ID, agent_mac: sel.agent, band: sel.band, timestamp: bar } : undefined,
    { ...slow, enabled: !!sel && bar !== undefined },
  )

  const columns: Column<CountMax>[] = [
    { key: 'node', header: '공유기', render: (r) => <span className="cell-main">{r.agent_name || nameOf(r.agent_mac)}</span> },
    {
      key: 'band',
      header: '대역',
      render: (r) => <Tag tone={bandTone[bandKey(r.band)]}>{bandLabel[bandKey(r.band)] ?? r.band}</Tag>,
    },
    { key: 'count', header: '최대', align: 'right', sort: (r) => r.count, render: (r) => <span className="num">{r.count}대</span> },
    { key: 'when', header: '그때', align: 'right', render: (r) => <span className="num cell-sub">{fmtPointTime(r.timestamp)}</span> },
  ]

  const color = bandColor[sel?.band ?? ''] ?? 'var(--series-lan)'
  const points: Point[] = (chart.data ?? []).map((p) => ({ t: p.timestamp, v: p.count }))
  const selRow = rows.find((r) => sel && r.agent_mac === sel.agent && bandKey(r.band) === sel.band)

  return (
    <Section title="접속 기기 수" description="공유기·대역별로 동시에 연결돼 있던 기기 수의 최대치입니다. 행을 누르면 그 대역의 추이를 봅니다." flush>
      {max.isLoading ? (
        <Loading text="공유기가 이력을 계산하는 중입니다. 1분 가까이 걸릴 수 있습니다." />
      ) : max.isError ? (
        <div className="st-chart-wrap">
          <ErrorNotice error={max.error} onRetry={() => max.refetch()} />
        </div>
      ) : !rows.length ? (
        <Empty title="이 기간에 기록이 없습니다.">이력 기능을 켠 뒤 시간이 지나면 기록이 쌓입니다.</Empty>
      ) : (
        <div className="st-grid2">
          <DataTable
            rows={rows}
            columns={columns}
            rowKey={(r) => `${r.agent_mac}-${r.band}`}
            onRowClick={(r) => {
              setPick({ agent: r.agent_mac, band: bandKey(r.band) })
              setBar(undefined)
            }}
            dense
          />
          <div className="st-chart-wrap">
            <h3 className="st-pane-title">
              {selRow ? `${selRow.agent_name || nameOf(selRow.agent_mac)} · ${bandLabel[sel!.band] ?? sel!.band}` : '추이'}
            </h3>
            {chart.isLoading ? (
              <Skeleton rows={4} />
            ) : chart.isError ? (
              <ErrorNotice error={chart.error} onRetry={() => chart.refetch()} />
            ) : points.length ? (
              <BarChart
                points={points}
                step={period.resolution}
                color={color}
                label="접속 기기 수 추이"
                unit="대"
                selected={bar}
                onSelect={(p) => setBar(p.t)}
              />
            ) : (
              <Empty title="이 대역의 기록이 없습니다." />
            )}
            {bar !== undefined && (
              <div className="mt-2">
                <p className="cell-sub">{fmtPointTime(bar)}에 연결돼 있던 기기</p>
                {list.isLoading ? (
                  <Skeleton rows={2} />
                ) : list.isError ? (
                  <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
                ) : list.data?.length ? (
                  <ul className="st-chips">
                    {list.data.map((m) => (
                      <li key={m}>
                        <Tag>{nameMac(m)}</Tag>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cell-sub">기기 목록이 없습니다.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Section>
  )
}

function RssiPane({ period, mac }: { period: Period; mac: string }) {
  const chart = useHistory<RssiPoint[]>(
    'history/station/rssi/chart',
    { s_id: S_ID, station_mac: mac, port: null, duration: period.duration, resolution: period.resolution },
    slow,
  )
  if (chart.isLoading) return <Skeleton rows={4} />
  if (chart.isError) return <ErrorNotice error={chart.error} onRetry={() => chart.refetch()} />
  const pts: Point[] = (chart.data ?? []).map((p) => ({
    t: p.timestamp,
    v: p.rssi,
    color: bandColor[bandKey(p.band)],
    note: `${p.agent_name} · ${bandLabel[bandKey(p.band)] ?? p.band}`,
  }))
  if (!pts.length) return <Empty title="이 기기의 신호 기록이 없습니다." />
  const bands = Array.from(new Set((chart.data ?? []).map((p) => bandKey(p.band))))
  return (
    <>
      {bands.length > 1 && (
        <p className="st-chart-caption">
          {bands.map((b) => (
            <span key={b} className="st-legend">
              <i style={{ background: bandColor[b] }} />
              {bandLabel[b] ?? b}
            </span>
          ))}
        </p>
      )}
      <LineChart points={pts} color="var(--series-5g)" label="신호 세기 추이" unit=" dBm" domain={[-95, -30]} />
    </>
  )
}

function DiscPane({ period, mac }: { period: Period; mac: string }) {
  const [start, setStart] = useState<number | undefined>(undefined)
  const chart = useHistory<DiscPoint[]>(
    'history/station/disconnection/count/chart',
    { s_id: S_ID, station_mac: mac, port: null, duration: period.duration, resolution: period.resolution },
    slow,
  )
  const state = useHistory<ConnState[]>(
    'history/station/connection/state',
    start !== undefined ? { s_id: S_ID, start, station_mac: mac } : undefined,
    { ...slow, enabled: start !== undefined },
  )
  if (chart.isLoading) return <Skeleton rows={4} />
  if (chart.isError) return <ErrorNotice error={chart.error} onRetry={() => chart.refetch()} />
  const pts: Point[] = (chart.data ?? []).map((p) => ({ t: p.start, v: p.count }))
  if (!pts.length) return <Empty title="이 기기의 끊김 기록이 없습니다." />
  return (
    <>
      <BarChart
        points={pts}
        step={period.resolution}
        color="var(--series-wan)"
        label="연결 끊김 횟수 추이"
        unit="회"
        selected={start}
        onSelect={(p) => setStart(p.t)}
      />
      {start !== undefined && (
        <div className="mt-2">
          <p className="cell-sub">{fmtPointTime(start)} 구간의 연결 변화</p>
          {state.isLoading ? (
            <Skeleton rows={2} />
          ) : state.isError ? (
            <ErrorNotice error={state.error} onRetry={() => state.refetch()} />
          ) : state.data?.length ? (
            <ul className="st-chips">
              {state.data.map((s, i) => (
                <li key={i}>
                  <Status tone={s.state ? 'ok' : 'bad'}>
                    {fmtPointTime(s.timestamp)} {s.state ? `${s.agent_name}에 연결` : '연결 끊김'}
                  </Status>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cell-sub">기록이 없습니다.</p>
          )}
        </div>
      )}
    </>
  )
}

type Tab = 'rssi' | 'disc'

function StationSection({ period, ready }: { period: Period; ready: boolean }) {
  const nameMac = useNames()
  const [tab, setTab] = useState<Tab>('rssi')
  const [mac, setMac] = useState<string | null>(null)
  const rssi = useHistory<RssiMin[]>('history/station/rssi/min', { s_id: S_ID, duration: period.duration }, { ...slow, enabled: ready && tab === 'rssi' })
  const disc = useHistory<DiscMax[]>(
    'history/station/disconnection/count/max',
    { s_id: S_ID, duration: period.duration },
    { ...slow, enabled: ready && tab === 'disc' },
  )

  const rssiRows = useMemo(() => [...(rssi.data ?? [])].sort((a, b) => a.rssi - b.rssi), [rssi.data])
  const discRows = useMemo(() => [...(disc.data ?? [])].filter((r) => r.count > 0).sort((a, b) => b.count - a.count), [disc.data])

  const rssiCols: Column<RssiMin>[] = [
    { key: 'name', header: '기기', render: (r) => <span className="cell-main">{nameMac(r.station_mac)}</span> },
    {
      key: 'rssi',
      header: '최저 신호',
      align: 'right',
      sort: (r) => r.rssi,
      render: (r) => (
        <div className="st-signal">
          <span className="num">{r.rssi} dBm</span>
          <Status tone={rssiTone(r.rssi)}>{rssiLabel(r.rssi)}</Status>
        </div>
      ),
    },
    {
      key: 'where',
      header: '그때',
      render: (r) => (
        <span className="cell-sub">
          {r.agent_name} · {bandLabel[bandKey(r.band)] ?? r.band} · <span className="num">{fmtPointTime(r.timestamp)}</span>
        </span>
      ),
    },
  ]
  const discCols: Column<DiscMax>[] = [
    { key: 'name', header: '기기', render: (r) => <span className="cell-main">{nameMac(r.station_mac)}</span> },
    { key: 'count', header: '최대 끊김', align: 'right', sort: (r) => r.count, render: (r) => <span className="num">시간당 {r.count}회</span> },
    {
      key: 'where',
      header: '그때',
      render: (r) => (
        <span className="cell-sub">
          {r.agent_name} · <span className="num">{fmtPointTime(r.start)}</span>
        </span>
      ),
    },
  ]

  const q = tab === 'rssi' ? rssi : disc
  const hasRows = tab === 'rssi' ? rssiRows.length > 0 : discRows.length > 0
  const current = mac ?? (tab === 'rssi' ? rssiRows[0]?.station_mac : discRows[0]?.station_mac) ?? null

  return (
    <Section
      flush
      title="기기별 연결 품질"
      description={
        <>
          <Term k="rssi">신호 세기</Term>가 가장 약했던 때와 와이파이가 자주 끊긴 기기를 찾습니다. 행을 누르면 그 기기의 추이를 봅니다.
        </>
      }
      actions={
        <Segmented<Tab>
          label="보기"
          value={tab}
          onChange={(v) => {
            setTab(v)
            setMac(null)
          }}
          options={[
            { value: 'rssi', label: '신호 약함' },
            { value: 'disc', label: '끊김' },
          ]}
        />
      }
    >
      {!ready || q.isLoading ? (
        <Loading text={ready ? '공유기가 이력을 계산하는 중입니다. 1분 가까이 걸릴 수 있습니다.' : '위 표를 먼저 불러온 뒤 이어서 불러옵니다.'} />
      ) : q.isError ? (
        <div className="st-chart-wrap">
          <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
        </div>
      ) : !hasRows ? (
        <Empty title={tab === 'rssi' ? '이 기간에 무선 기기 기록이 없습니다.' : '이 기간에 끊긴 기기가 없습니다.'} />
      ) : (
        <div className="st-grid2">
          {tab === 'rssi' ? (
            <DataTable rows={rssiRows} columns={rssiCols} rowKey={(r) => r.station_mac} onRowClick={(r) => setMac(r.station_mac)} dense />
          ) : (
            <DataTable rows={discRows} columns={discCols} rowKey={(r) => r.station_mac} onRowClick={(r) => setMac(r.station_mac)} dense />
          )}
          <div className="st-chart-wrap">
            <h3 className="st-pane-title">{current ? nameMac(current) : ''}</h3>
            {current &&
              (tab === 'rssi' ? (
                <RssiPane key={`${current}-${period.key}`} period={period} mac={current} />
              ) : (
                <DiscPane key={`${current}-${period.key}`} period={period} mac={current} />
              ))}
          </div>
        </div>
      )}
    </Section>
  )
}

export default function History() {
  const config = useRpc<HistorydConfig>('historyd/config', undefined, { staleTime: 60_000 })
  const storage = useRpc<HistorydStorage>('historyd/storage', undefined, { staleTime: 60_000, retry: false })
  const [periodKey, setPeriodKey] = useState('day')

  const keep = storage.data?.duration ?? 62
  const periods = PERIODS.filter((p) => p.duration <= keep)
  const period = periods.find((p) => p.key === periodKey) ?? periods[0] ?? PERIODS[0]
  const enabled = config.data?.enable === true
  const countMax = useHistory<CountMax[]>('history/station/count/max', { s_id: S_ID, duration: period.duration }, { ...slow, enabled })
  const countReady = !countMax.isLoading

  const storageText = storage.data
    ? `${storage.data.storage_type === 'usb' ? 'USB 메모리' : '공유기 내부 메모리'}에 ${storage.data.duration}일치 보관`
    : undefined

  return (
    <Page
      title="연결 이력"
      description={
        <>
          지난 기간 동안 몇 대가 연결돼 있었는지, 어떤 기기의 신호가 약했고 자주 끊겼는지 봅니다.
          {storageText ? ` ${storageText}.` : ''}
        </>
      }
      actions={
        enabled ? (
          <Segmented label="기간" value={period.key} onChange={setPeriodKey} options={periods.map((p) => ({ value: p.key, label: p.label }))} />
        ) : undefined
      }
    >
      {config.isLoading ? (
        <Skeleton rows={6} />
      ) : config.isError ? (
        <ErrorNotice error={config.error} onRetry={() => config.refetch()} />
      ) : !enabled ? (
        <Notice tone="info" title="연결 이력 기록이 꺼져 있습니다">
          <p>
            이력을 보려면 먼저 기록을 켜야 합니다. 시스템 메뉴의 <Link to="/system/logging">로그 · 알림</Link> 화면에서 네트워크 히스토리를 켜세요. 켠 뒤부터 기록이
            쌓입니다.
          </p>
        </Notice>
      ) : (
        <>
          <CountSection key={`c-${period.key}`} period={period} />
          <StationSection key={`s-${period.key}`} period={period} ready={countReady} />
        </>
      )}
    </Page>
  )
}
