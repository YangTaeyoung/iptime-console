import { useMemo, useState, type MouseEvent } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Page, DataTable, type Column } from '../../components/patterns'
import { Empty, ErrorNotice, Notice, Segmented, Skeleton, Status } from '../../components/ui'
import { admin } from '../mcp/api'
import '../usage/usage.css'
import './quality.css'

interface QualityDay {
  date: string
  sent: number
  failed: number
  avgMs: number | null
  maxMs: number | null
  badMinutes: number
  minutesRecorded: number
}

type MinuteRow = [sent: number, failed: number, sumMs: number, maxMs: number]

interface QualityRange {
  from: string
  to: string
  days: QualityDay[]
  since: string | null
  last: { at: string | number; ms: number | null } | null
  down: boolean
  detail: null | { date: string; minutes: Record<string, MinuteRow> }
}

type Period = 'today' | '7d' | '30d'

const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
const kstClock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const kstHm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const today = () => kstDay.format(new Date())

function shift(date: string, days: number) {
  const t = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + days * 86_400_000
  return new Date(t).toISOString().slice(0, 10)
}

function rangeOf(p: Period): [string, string] {
  const t = today()
  if (p === 'today') return [t, t]
  if (p === '7d') return [shift(t, -6), t]
  return [shift(t, -29), t]
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const weekday = (d: string) => WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]
const longDay = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${weekday(d)})`

function toDate(at: string | number) {
  if (typeof at === 'number') return new Date(at > 1e12 ? at : at * 1000)
  return new Date(at)
}

function availability(sent: number, failed: number) {
  if (!sent) return null
  return 1 - failed / sent
}

function formatPct(v: number | null) {
  if (v == null) return '—'
  if (v >= 1) return '100%'
  return `${(Math.floor(v * 10000) / 100).toFixed(2)}%`
}

const formatMs = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : `${Math.round(v)} ms`)

function formatMinutes(m: number) {
  if (m < 60) return `${m}분`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`
}

function niceMs(v: number) {
  const steps = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
  return steps.find((s) => s >= v) ?? Math.ceil(v / 1000) * 1000
}

const hm = (i: number) => `${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`

function useQuality(from: string, to: string, date: string) {
  return useQuery({
    queryKey: ['quality', from, to, date],
    queryFn: () => admin<QualityRange>(`/quality?from=${from}&to=${to}&date=${date}`),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

export default function Quality() {
  const [period, setPeriod] = useState<Period>('today')
  const [from, to] = rangeOf(period)
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked && picked >= from && picked <= to ? picked : to
  const q = useQuality(from, to, day)
  const data = q.data

  const totals = useMemo(() => {
    const days = data?.days ?? []
    let sent = 0
    let failed = 0
    let okCount = 0
    let msSum = 0
    let bad = 0
    let max: { ms: number; date: string } | null = null
    for (const d of days) {
      sent += d.sent
      failed += d.failed
      bad += d.badMinutes
      const ok = d.sent - d.failed
      if (ok > 0 && d.avgMs != null) {
        okCount += ok
        msSum += d.avgMs * ok
      }
      if (d.maxMs != null && (!max || d.maxMs > max.ms)) max = { ms: d.maxMs, date: d.date }
    }
    return { sent, failed, avg: okCount ? msSum / okCount : null, max, bad, recorded: days.length }
  }, [data])

  const single = period === 'today'
  const avail = availability(totals.sent, totals.failed)
  const lastAt = data?.last ? toDate(data.last.at) : null
  const since = data?.since ? data.since.slice(0, 10) : null

  const columns: Column<QualityDay>[] = [
    {
      key: 'date',
      header: '날짜',
      sort: (d) => d.date,
      render: (d) => <span className={d.date === day ? 'q-day is-on' : 'q-day'}>{longDay(d.date)}</span>,
    },
    {
      key: 'avail',
      header: '가용률',
      align: 'right',
      sort: (d) => availability(d.sent, d.failed) ?? -1,
      render: (d) => <span className="num">{formatPct(availability(d.sent, d.failed))}</span>,
    },
    { key: 'avg', header: '평균 응답', align: 'right', sort: (d) => d.avgMs ?? -1, render: (d) => <span className="num">{formatMs(d.avgMs)}</span> },
    { key: 'max', header: '가장 느림', align: 'right', sort: (d) => d.maxMs ?? -1, render: (d) => <span className="num">{formatMs(d.maxMs)}</span> },
    {
      key: 'bad',
      header: '끊긴 시간',
      align: 'right',
      sort: (d) => d.badMinutes,
      render: (d) =>
        d.badMinutes ? (
          <Status tone="bad">
            <span className="num">{formatMinutes(d.badMinutes)}</span>
          </Status>
        ) : (
          <span className="q-muted">없음</span>
        ),
    },
    {
      key: 'rec',
      header: '측정한 시간',
      align: 'right',
      sort: (d) => d.minutesRecorded,
      render: (d) => <span className="num q-muted">{formatMinutes(d.minutesRecorded)}</span>,
    },
  ]

  return (
    <Page
      title="인터넷 품질"
      description="집 인터넷이 외부와 잘 연결되는지, 응답이 얼마나 빠른지 15초마다 확인해 기록합니다. 끊겼던 때와 느려졌던 때를 날짜·분 단위로 볼 수 있어요."
      actions={
        <Segmented<Period>
          label="기간"
          value={period}
          onChange={(p) => {
            setPeriod(p)
            setPicked(null)
          }}
          options={[
            { value: 'today', label: '오늘' },
            { value: '7d', label: '7일' },
            { value: '30d', label: '30일' },
          ]}
        />
      }
    >
      {q.error && !data ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : !data ? (
        <Skeleton rows={8} />
      ) : (
        <>
          <div className="q-now">
            {data.last == null ? (
              <Status tone="idle">아직 측정 기록이 없어요</Status>
            ) : data.down ? (
              <Status tone="bad">응답 없음</Status>
            ) : (
              <Status tone="ok">
                응답 중 · <span className="num">{formatMs(data.last.ms)}</span>
              </Status>
            )}
            {lastAt && !Number.isNaN(lastAt.getTime()) && (
              <span className="q-now-at">
                마지막 확인 <span className="num">{kstClock.format(lastAt)}</span>
              </span>
            )}
          </div>

          <Notice tone="info" title={since ? `${longDay(since)}부터 기록하고 있어요` : '측정 방식'}>
            <p>
              집 안 서버가 15초마다 1.1.1.1과 8.8.8.8에 연결을 시도해, 둘 중 하나라도 답하면 성공으로 치고 더 빠른 쪽의 응답 시간을 남깁니다. 값은 이
              서버에서 잰 것이라 기기마다 체감은 다를 수 있습니다.
            </p>
            <p>
              응답 시간이 수십 ms 안팎이면 보통입니다. 수백 ms 이상이 자주 보이거나 끊긴 시간이 반복되면 회선이나 공유기 쪽 문제를 의심해 볼 만합니다.
            </p>
          </Notice>

          <div className="usage-stats">
            <div className="usage-stat">
              <p className="usage-stat-label">가용률</p>
              <p className="usage-stat-value num">{formatPct(avail)}</p>
              <p className="usage-stat-sub num">
                {totals.sent ? `${totals.sent.toLocaleString('ko-KR')}번 중 ${totals.failed.toLocaleString('ko-KR')}번 실패` : '측정 없음'}
              </p>
            </div>
            <div className="usage-stat">
              <p className="usage-stat-label">평균 응답</p>
              <p className="usage-stat-value num">{formatMs(totals.avg)}</p>
            </div>
            <div className="usage-stat">
              <p className="usage-stat-label">가장 느렸던 응답</p>
              <p className="usage-stat-value num">{formatMs(totals.max?.ms)}</p>
              {totals.max && !single && <p className="usage-stat-sub">{longDay(totals.max.date)}</p>}
            </div>
            <div className="usage-stat">
              <p className="usage-stat-label">끊긴 시간</p>
              <p className="usage-stat-value num">{formatMinutes(totals.bad)}</p>
              {!single && <p className="usage-stat-sub">기록된 {totals.recorded}일 기준</p>}
            </div>
          </div>

          <section className="usage-chart">
            <header className="usage-chart-head">
              <h2>{day === today() ? '오늘' : longDay(day)} 분 단위 응답 시간</h2>
              <ul className="usage-legend">
                <li>
                  <span className="usage-key usage-key-down" aria-hidden />
                  평균 응답
                </li>
                <li>
                  <span className="usage-key q-key-bad" aria-hidden />
                  실패
                </li>
              </ul>
            </header>
            {data.detail && data.detail.date === day ? (
              <MinuteChart minutes={data.detail.minutes} isToday={day === today()} />
            ) : q.isFetching ? (
              <Skeleton rows={4} />
            ) : (
              <Empty title="이 날은 기록이 없어요" />
            )}
          </section>

          {!single && (
            <section className="usage-devices">
              <header className="usage-chart-head">
                <h2>날짜별</h2>
                <p className="usage-chart-meta">줄을 누르면 위 그래프가 그날로 바뀝니다.</p>
              </header>
              <DataTable
                rows={data.days}
                columns={columns}
                rowKey={(d) => d.date}
                onRowClick={(d) => setPicked(d.date)}
                initialSort={{ key: 'date', dir: 'desc' }}
                empty={<Empty title="아직 기록이 없어요">몇 분 뒤 다시 확인해 주세요.</Empty>}
              />
            </section>
          )}
        </>
      )}
    </Page>
  )
}

interface Minute {
  sent: number
  failed: number
  avg: number | null
  max: number | null
}

/** 하루 1440분의 평균 응답 시간 선과 실패한 분 표시. 마우스를 올리면 그 분의 값을 띄운다. */
function MinuteChart({ minutes, isToday }: { minutes: Record<string, MinuteRow>; isToday: boolean }) {
  const [hover, setHover] = useState<number | null>(null)

  const rows = useMemo(() => {
    const out: (Minute | null)[] = Array.from({ length: 1440 }, () => null)
    for (const [k, v] of Object.entries(minutes)) {
      const i = +k.slice(0, 2) * 60 + +k.slice(3, 5)
      if (!(i >= 0 && i < 1440)) continue
      const [sent, failed, sumMs, maxMs] = v
      const ok = sent - failed
      out[i] = { sent, failed, avg: ok > 0 ? sumMs / ok : null, max: ok > 0 ? maxMs : null }
    }
    return out
  }, [minutes])

  const top = niceMs(Math.max(0, ...rows.map((r) => r?.avg ?? 0)))
  const path = useMemo(() => {
    const y = (ms: number) => 100 - (Math.min(ms, top) / top) * 100
    let d = ''
    let open = false
    rows.forEach((r, i) => {
      if (r?.avg == null) {
        open = false
        return
      }
      d += `${open ? 'L' : 'M'}${i + 0.5} ${y(r.avg).toFixed(2)}`
      open = true
    })
    return d
  }, [rows, top])

  const nowIdx = isToday ? (() => {
    const [h, m] = kstHm.format(new Date()).split(':')
    return +h * 60 + +m
  })() : 1440

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - box.left) / box.width) * 1440)
    setHover(Math.max(0, Math.min(1439, i)))
  }

  const tip = hover != null ? rows[hover] : undefined
  const recorded = rows.some(Boolean)

  return (
    <div className="qchart">
      <div className="qchart-axis" aria-hidden>
        <span className="num">{top} ms</span>
        <span className="num">{top / 2}</span>
        <span className="num">0</span>
      </div>
      <div className="qchart-main">
        <div className="qchart-plot" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          <div className="qchart-grid" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          {nowIdx < 1440 && <div className="qchart-future" style={{ left: `${(nowIdx / 1440) * 100}%` }} aria-hidden />}
          <svg className="qchart-svg" viewBox="0 0 1440 100" preserveAspectRatio="none" role="img" aria-label="분 단위 평균 응답 시간">
            {rows.map((r, i) =>
              r && r.failed > 0 ? (
                <rect
                  key={i}
                  className={r.failed >= r.sent ? 'qchart-fail' : 'qchart-fail is-partial'}
                  x={i}
                  y={r.failed >= r.sent ? 0 : 92}
                  width={1}
                  height={r.failed >= r.sent ? 100 : 8}
                />
              ) : null,
            )}
            <path className="qchart-line" d={path} />
          </svg>
          {hover != null && <div className="qchart-cursor" style={{ left: `${((hover + 0.5) / 1440) * 100}%` }} aria-hidden />}
          {hover != null && (
            <div
              className="ubars-tip"
              role="tooltip"
              style={{ left: `${((hover + 0.5) / 1440) * 100}%` }}
              data-edge={hover < 1440 * 0.15 ? 'start' : hover > 1440 * 0.85 ? 'end' : undefined}
            >
              <p className="ubars-tip-title num">{hm(hover)}</p>
              {!tip ? (
                <p className="ubars-tip-row">기록 없음</p>
              ) : (
                <>
                  <p className="ubars-tip-row">
                    평균 <b className="num">{formatMs(tip.avg)}</b>
                  </p>
                  <p className="ubars-tip-row">
                    가장 느림 <b className="num">{formatMs(tip.max)}</b>
                  </p>
                  <p className="ubars-tip-row">
                    실패{' '}
                    <b className="num">
                      {tip.failed}/{tip.sent}번
                    </b>
                  </p>
                </>
              )}
            </div>
          )}
          {!recorded && <p className="qchart-empty">이 날은 기록이 없어요</p>}
        </div>
        <div className="qchart-ticks" aria-hidden>
          {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
            <span key={h} className="num" style={{ left: `${(h / 24) * 100}%` }}>
              {h}시
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
