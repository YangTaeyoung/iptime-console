import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Page, DataTable, type Column } from '../../components/patterns'
import { Drawer, Empty, ErrorNotice, Notice, Segmented, Skeleton } from '../../components/ui'
import { Pictogram, guessKind } from '../../components/Pictogram'
import { Term } from '../../components/Term'
import { formatBytes, formatDateTime } from '../../lib/format'
import { admin } from '../mcp/api'
import { UsageBars, type Bar } from './UsageBars'
import './usage.css'

interface UsageDay {
  date: string
  wanDown: number
  wanUp: number
  lanDown: number
  lanUp: number
  hours: { down: number; up: number }[]
}

interface UsageDevice {
  mac: string
  name: string | null
  node: string | null
  down: number
  up: number
  days: Record<string, [number, number]>
  hours?: [number, number][]
}

interface UsageRange {
  from: string
  to: string
  days: UsageDay[]
  devices: UsageDevice[]
  collecting: { since: string | null; lastSampleAt: string | null; lastError: string | null }
}

type Period = 'today' | '7d' | '30d' | 'month'

const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = () => kstDay.format(new Date())

function shift(date: string, days: number) {
  const t = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + days * 86_400_000
  return new Date(t).toISOString().slice(0, 10)
}

function rangeOf(p: Period): [string, string] {
  const t = today()
  if (p === 'today') return [t, t]
  if (p === '7d') return [shift(t, -6), t]
  if (p === '30d') return [shift(t, -29), t]
  return [`${t.slice(0, 8)}01`, t]
}

function datesBetween(from: string, to: string) {
  const out: string[] = []
  for (let d = from; d <= to; d = shift(d, 1)) out.push(d)
  return out
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const weekday = (d: string) => WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
const longDay = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${weekday(d)})`

function hourBars(hours: { down: number; up: number }[] | [number, number][] | undefined, day: string): Bar[] {
  const isToday = day === today()
  const nowHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  return Array.from({ length: 24 }, (_, h) => {
    const v = hours?.[h]
    const [down, up] = Array.isArray(v) ? v : [v?.down ?? 0, v?.up ?? 0]
    return {
      key: String(h),
      tick: h % 6 === 0 ? `${h}시` : undefined,
      label: `${h}시 ~ ${h + 1}시`,
      down,
      up,
      missing: !hours || (isToday && h > nowHour),
    }
  })
}

function useUsage(from: string, to: string) {
  return useQuery({
    queryKey: ['usage', from, to],
    queryFn: () => admin<UsageRange>(`/usage?from=${from}&to=${to}`),
    refetchInterval: 60_000,
    retry: false,
  })
}

const deviceName = (d: UsageDevice) => d.name || d.mac

export default function Usage() {
  const [period, setPeriod] = useState<Period>('7d')
  const [from, to] = rangeOf(period)
  const q = useUsage(from, to)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const [device, setDevice] = useState<UsageDevice | null>(null)

  const data = q.data
  const dates = useMemo(() => datesBetween(from, to), [from, to])
  const byDate = useMemo(() => new Map(data?.days.map((d) => [d.date, d])), [data])
  const since = data?.collecting.since ?? null

  const totals = useMemo(() => {
    const down = data?.days.reduce((s, d) => s + d.wanDown, 0) ?? 0
    const up = data?.days.reduce((s, d) => s + d.wanUp, 0) ?? 0
    const lan = data?.devices.reduce((s, d) => s + d.down + d.up, 0) ?? 0
    return { down, up, lan, recorded: data?.days.length ?? 0 }
  }, [data])

  const single = period === 'today'
  const focusDay = single ? to : (pickedDay && pickedDay >= from && pickedDay <= to ? pickedDay : null)
  const focus = focusDay ? byDate.get(focusDay) : undefined

  const dayBars: Bar[] = dates.map((d) => {
    const x = byDate.get(d)
    return {
      key: d,
      tick: dates.length <= 10 || d.endsWith('01') || +d.slice(8) % 5 === 0 ? md(d) : undefined,
      label: longDay(d),
      down: x?.wanDown ?? 0,
      up: x?.wanUp ?? 0,
      missing: !x,
    }
  })

  const peakHour = useMemo(() => {
    const day = byDate.get(to)
    if (!day) return null
    let best = -1
    let h = 0
    day.hours.forEach((x, i) => {
      if (x.down + x.up > best) {
        best = x.down + x.up
        h = i
      }
    })
    return best > 0 ? { h, bytes: best } : null
  }, [byDate, to])

  const top = data?.devices[0]

  const columns: Column<UsageDevice>[] = [
    {
      key: 'name',
      header: '기기',
      sort: (d) => deviceName(d),
      render: (d) => (
        <span className="usage-dev">
          <Pictogram kind={guessKind(d.name ?? undefined)} size={22} />
          <span className="usage-dev-text">
            <span className="usage-dev-name">{deviceName(d)}</span>
            {d.name && <span className="usage-dev-mac num">{d.mac}</span>}
          </span>
        </span>
      ),
    },
    { key: 'node', header: '연결 위치', sort: (d) => d.node ?? '', render: (d) => d.node ?? '—' },
    { key: 'down', header: '다운로드', align: 'right', sort: (d) => d.down, render: (d) => <span className="num">{formatBytes(d.down)}</span> },
    { key: 'up', header: '업로드', align: 'right', sort: (d) => d.up, render: (d) => <span className="num">{formatBytes(d.up)}</span> },
    {
      key: 'share',
      header: '합계',
      width: '26%',
      sort: (d) => d.down + d.up,
      render: (d) => {
        const share = totals.lan ? (d.down + d.up) / totals.lan : 0
        return (
          <span className="usage-share">
            <span className="usage-share-track" aria-hidden>
              <span className="usage-share-fill" style={{ width: `${Math.max(share * 100, 0.5)}%` }} />
            </span>
            <span className="num usage-share-val">{formatBytes(d.down + d.up)}</span>
            <span className="num usage-share-pct">{(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%</span>
          </span>
        )
      },
    },
  ]

  return (
    <Page
      title="사용량 통계"
      description={
        <>
          날짜별·기기별로 데이터를 얼마나 썼는지 보여줍니다. 인터넷 합계는 공유기 <Term k="wan">WAN</Term> 포트를 지나간 양이고, 기기별
          양은 집 안 기기끼리 주고받은 것도 포함합니다.
        </>
      }
      actions={
        <Segmented<Period>
          label="기간"
          value={period}
          onChange={(p) => {
            setPeriod(p)
            setPickedDay(null)
          }}
          options={[
            { value: 'today', label: '오늘' },
            { value: '7d', label: '7일' },
            { value: '30d', label: '30일' },
            { value: 'month', label: '이번 달' },
          ]}
        />
      }
    >
      {q.error ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : !data ? (
        <Skeleton rows={8} />
      ) : (
        <>
          {since && since > from && (
            <Notice tone="info" title={`${longDay(since)}부터 기록하고 있어요`}>
              <p>
                공유기는 지난 사용량을 따로 보관하지 않아서, 이 콘솔의 서버가 1분마다 공유기의 누적 카운터를 읽어 차이를 쌓습니다. 그 전 날짜는
                비어 있습니다.
              </p>
            </Notice>
          )}
          {data.collecting.lastError && (
            <Notice tone="warn" title="최근 수집에 실패했어요">
              <p>{data.collecting.lastError}</p>
            </Notice>
          )}

          <div className="usage-stats">
            <div className="usage-stat">
              <p className="usage-stat-label">
                <span className="usage-key usage-key-down" aria-hidden />
                인터넷 다운로드
              </p>
              <p className="usage-stat-value num">{formatBytes(totals.down)}</p>
            </div>
            <div className="usage-stat">
              <p className="usage-stat-label">
                <span className="usage-key usage-key-up" aria-hidden />
                인터넷 업로드
              </p>
              <p className="usage-stat-value num">{formatBytes(totals.up)}</p>
            </div>
            {single ? (
              <div className="usage-stat">
                <p className="usage-stat-label">가장 바빴던 시간</p>
                <p className="usage-stat-value num">{peakHour ? `${peakHour.h}시` : '—'}</p>
                {peakHour && <p className="usage-stat-sub num">{formatBytes(peakHour.bytes)}</p>}
              </div>
            ) : (
              <div className="usage-stat">
                <p className="usage-stat-label">하루 평균</p>
                <p className="usage-stat-value num">{totals.recorded ? formatBytes((totals.down + totals.up) / totals.recorded) : '—'}</p>
                <p className="usage-stat-sub">기록된 {totals.recorded}일 기준</p>
              </div>
            )}
            <div className="usage-stat">
              <p className="usage-stat-label">가장 많이 쓴 기기</p>
              <p className="usage-stat-value usage-stat-name">{top ? deviceName(top) : '—'}</p>
              {top && <p className="usage-stat-sub num">{formatBytes(top.down + top.up)}</p>}
            </div>
          </div>

          {!single && (
            <section className="usage-chart">
              <header className="usage-chart-head">
                <h2>날짜별 인터넷 사용량</h2>
                <Legend />
              </header>
              <UsageBars bars={dayBars} selected={focusDay ?? undefined} onSelect={(k) => setPickedDay(k === pickedDay ? null : k)} />
              {!focusDay && <p className="usage-chart-hint">막대를 누르면 그날의 시간대별 사용량을 볼 수 있어요.</p>}
            </section>
          )}

          {focusDay && (
            <section className="usage-chart">
              <header className="usage-chart-head">
                <h2>{single ? '시간대별 인터넷 사용량' : `${longDay(focusDay)} 시간대별`}</h2>
                <Legend />
              </header>
              <UsageBars bars={hourBars(focus?.hours, focusDay)} />
            </section>
          )}

          <section className="usage-devices">
            <header className="usage-chart-head">
              <h2>기기별 사용량</h2>
              <p className="usage-chart-meta">{data.devices.length}대</p>
            </header>
            <DataTable
              rows={data.devices}
              columns={columns}
              rowKey={(d) => d.mac}
              onRowClick={setDevice}
              initialSort={{ key: 'share', dir: 'desc' }}
              empty={<Empty title="아직 기록된 사용량이 없어요">1~2분 뒤 다시 확인해 주세요.</Empty>}
            />
            {data.collecting.lastSampleAt && (
              <p className="usage-chart-hint">마지막 기록 {formatDateTime(Date.parse(data.collecting.lastSampleAt) / 1000)}</p>
            )}
          </section>
        </>
      )}

      <Drawer open={!!device} onClose={() => setDevice(null)} title={device ? deviceName(device) : ''}>
        {device && (
          <div className="usage-drawer">
            <dl className="usage-drawer-sum">
              <div>
                <dt>다운로드</dt>
                <dd className="num">{formatBytes(device.down)}</dd>
              </div>
              <div>
                <dt>업로드</dt>
                <dd className="num">{formatBytes(device.up)}</dd>
              </div>
              <div>
                <dt>연결 위치</dt>
                <dd>{device.node ?? '—'}</dd>
              </div>
              <div>
                <dt>MAC</dt>
                <dd className="num">{device.mac}</dd>
              </div>
            </dl>
            <header className="usage-chart-head">
              <h3>{single ? '시간대별' : '날짜별'}</h3>
              <Legend />
            </header>
            <UsageBars
              compact
              bars={
                single
                  ? hourBars(device.hours, to)
                  : dates.map((d) => ({
                      key: d,
                      tick: dates.length <= 10 || +d.slice(8) % 5 === 0 ? md(d) : undefined,
                      label: longDay(d),
                      down: device.days[d]?.[0] ?? 0,
                      up: device.days[d]?.[1] ?? 0,
                      missing: !byDate.has(d),
                    }))
              }
            />
          </div>
        )}
      </Drawer>
    </Page>
  )
}

function Legend() {
  return (
    <ul className="usage-legend">
      <li>
        <span className="usage-key usage-key-down" aria-hidden />
        다운로드
      </li>
      <li>
        <span className="usage-key usage-key-up" aria-hidden />
        업로드
      </li>
    </ul>
  )
}
