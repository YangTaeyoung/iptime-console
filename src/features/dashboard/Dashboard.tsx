import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useRpc } from '../../api/hooks'
import type { InterfaceInfo, PortLinkStatus, ProductInfo, Station, SyslogEntry, SystemInfo } from '../../api/types'
import { Segmented, Skeleton, Status, ErrorNotice } from '../../components/ui'
import { Pictogram, guessKind } from '../../components/Pictogram'
import { bandLabel, bandOf, formatDuration, linkLabel, rssiTone } from '../../lib/format'
import { Scope } from './Scope'
import { useThroughput, type SeriesKey } from './useThroughput'
import { stationName } from './DeviceDrawer'
import { useQuery } from '@tanstack/react-query'
import { admin, useServerEvents } from '../../api/admin'
import { isNew, useDeviceLabels } from '../../lib/devices'
import { formatBytes } from '../../lib/format'
import { ServerAlerts } from './ServerAlerts'
import { kindMeta, nameMacs, parseEvent } from './events'
import { RECENT_LOG_PARAMS } from './logs'
import { Term } from '../../components/Term'
import type { GlossaryKey } from '../../lib/glossary'
import { nodeOnline, type MeshNode, type MeshTopology } from '../../lib/mesh'
import './dashboard.css'

const ROWS: { key: SeriesKey; label: string; trace: string; band?: string; term?: GlossaryKey }[] = [
  { key: 'wanDown', label: '인터넷 다운로드', trace: 'var(--trace-wan)', term: 'wan' },
  { key: 'wanUp', label: '인터넷 업로드', trace: 'var(--trace-wan-up)' },
  { key: 'wired', label: '유선', trace: 'var(--trace-lan)', term: 'lan' },
  { key: '5g', label: '5 GHz', trace: 'var(--trace-5g)', band: '5g', term: 'band5g' },
  { key: '2g', label: '2.4 GHz', trace: 'var(--trace-2g)', band: '2g', term: 'band2g' },
  { key: '6g', label: '6 GHz', trace: 'var(--trace-6g)', band: '6g', term: 'band6g' },
]

function backhaulLabel(a: MeshNode): string {
  const c = (a.connection ?? '').toUpperCase()
  if (c === 'WIRED') return a.link ? `유선 ${a.link >= 1000 ? `${a.link / 1000}G` : `${a.link}M`}` : '유선'
  if (c.startsWith('WIRELESS')) {
    const r = Number(a.near_agent_rssi)
    return r ? `무선 ${r} dBm` : '무선'
  }
  return ''
}

export default function Dashboard() {
  const sys = useRpc<SystemInfo>('system/info', undefined, { refetchInterval: 30_000 })
  const wan = useRpc<InterfaceInfo>('network/interface/wan1/info', undefined, { refetchInterval: 15_000 })
  const product = useRpc<ProductInfo>('product/info', undefined, { staleTime: Infinity })
  const meshQ = useRpc<MeshTopology>('easymesh/show/agent', undefined, { refetchInterval: 30_000, retry: false })
  const ports = useRpc<PortLinkStatus[]>('port/link/status', undefined, { refetchInterval: 15_000 })
  const logs = useRpc<SyslogEntry[]>('syslog/show', RECENT_LOG_PARAMS, { refetchInterval: 15_000, retry: false })
  const { series, stations, stationsError } = useThroughput()

  const [nodeFilter, setNodeFilter] = useState<string>('all')
  const [windowMs, setWindowMs] = useState(120_000)
  const navigate = useNavigate()
  const { label } = useDeviceLabels()
  const alerts = useServerEvents(30)
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const todayUsage = useQuery({
    queryKey: ['usage', todayKey, todayKey],
    queryFn: () => admin<{ devices: { mac: string; down: number; up: number }[] }>(`/usage?from=${todayKey}&to=${todayKey}`),
    select: (r) => new Map(r.devices.map((d) => [d.mac.toUpperCase(), d.down + d.up])),
    refetchInterval: 60_000,
    retry: false,
  })
  const nameOfStation = (s: Station) => {
    const rn = stationName(s)
    return label(s.mac, rn === s.mac ? null : rn)
  }

  const controllerMac = product.data?.mac?.toUpperCase()

  const nodes = useMemo(() => {
    type N = { mac: string; name: string; model: string; online: boolean; controller: boolean; backhaul: string; upstream?: string }
    const list: N[] = []
    const add = (a: MeshNode, controller: boolean) => {
      const mac = a.mac?.toUpperCase()
      if (!mac || list.some((n) => n.mac === mac)) return
      const up = a.upstream_mac?.toUpperCase()
      list.push({
        mac,
        name: a.nickname || (controller ? '메인 공유기' : '메시 노드'),
        model: (a.product_name ?? '').replace('ipTIME ', ''),
        online: nodeOnline(a),
        controller,
        backhaul: controller ? '' : backhaulLabel(a),
        upstream: up && up !== '00:00:00:00:00:00' ? up : undefined,
      })
    }
    for (const c of meshQ.data?.controller ?? []) add(c, true)
    if (!list.length && controllerMac)
      add({ mac: controllerMac, product_name: product.data?.name, connection: 'WIRED' }, true)
    for (const a of meshQ.data?.agent ?? []) add(a, false)
    for (const s of stations ?? []) {
      const up = s.connection.upstream_mac?.toUpperCase()
      if (up && !list.some((n) => n.mac === up)) list.push({ mac: up, name: '메시 노드', model: '', online: true, controller: false, backhaul: '' })
    }
    return list
  }, [meshQ.data, stations, controllerMac, product.data])

  const nodeName = (mac: string) => nodes.find((n) => n.mac === mac?.toUpperCase())?.name ?? mac

  const perNode = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of stations ?? []) {
      const k = s.connection.upstream_mac?.toUpperCase()
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }, [stations])

  const TOP = 12
  const usageOf = (s: Station) => todayUsage.data?.get(s.mac.toUpperCase()) ?? 0
  const allList = stations ?? []
  const visible =
    nodeFilter === 'all'
      ? [...allList]
          .sort((a, b) => Number(isNew(nameOfStation(b).firstSeen)) - Number(isNew(nameOfStation(a).firstSeen)) || usageOf(b) - usageOf(a))
          .slice(0, TOP)
      : allList
          .filter((s) => s.connection.upstream_mac?.toUpperCase() === nodeFilter)
          .sort((a, b) => nameOfStation(a).name.localeCompare(nameOfStation(b).name, 'ko'))

  const enabledBands = new Set((sys.data?.easymesh?.info ?? []).filter((b) => b.enable).map((b) => b.band))
  const rows = ROWS.filter((r) => !r.band || enabledBands.size === 0 || enabledBands.has(r.band))

  const wanUp = wan.data ? wan.data.link && wan.data.status === 'up' : undefined
  const offlineNodes = nodes.filter((n) => !n.online)
  const weakDevices = (stations ?? []).filter((s) => s.connection.wireless && s.connection.wireless.rssi < -75)

  let verdict: { tone: 'ok' | 'warn' | 'bad'; title: string; reason: string } = { tone: 'ok', title: '정상', reason: '' }
  if (wanUp === false) verdict = { tone: 'bad', title: '인터넷 끊김', reason: 'WAN 포트에 연결이 없거나 주소를 받지 못했습니다.' }
  else if (offlineNodes.length) verdict = { tone: 'warn', title: '주의', reason: `${offlineNodes.map((n) => n.name).join(', ')} 연결이 끊겼습니다.` }
  else if (weakDevices.length >= 3) verdict = { tone: 'warn', title: '신호 약함', reason: `기기 ${weakDevices.length}대가 −75 dBm 아래입니다.` }
  else verdict.reason = `인터넷과 메시 노드 ${nodes.length}개가 모두 연결되어 있습니다.`

  const nameByMac = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of stations ?? []) {
      const n = s.info.name?.trim()
      if (n) m.set(s.mac.toUpperCase(), n)
    }
    for (const n of nodes) m.set(n.mac, n.name)
    return m
  }, [stations, nodes])
  const events = (logs.data ?? []).slice(0, 40).map((e) => {
    const p = parseEvent(e)
    return { ...p, text: nameMacs(p.text, (mac) => nameByMac.get(mac)) }
  })

  return (
    <div className="dash">
      <header className="dash-head">
        <div className={`verdict verdict-${verdict.tone}`}>
          <h1>
            <span className="verdict-mark" aria-hidden />
            {wan.isLoading ? '확인 중' : verdict.title}
          </h1>
          <p>{wan.isLoading ? ' ' : verdict.reason}</p>
        </div>
        <dl className="dash-facts">
          <div>
            <dt>
              <Term k="publicIp" />
            </dt>
            <dd className="num">{wan.data?.ip || '—'}</dd>
          </div>
          <div>
            <dt>가동 시간</dt>
            <dd className="num">{sys.data ? formatDuration(sys.data.uptime) : '—'}</dd>
          </div>
          <div>
            <dt>접속 기기</dt>
            <dd className="num">{stations ? `${stations.length}대` : '—'}</dd>
          </div>
          <div>
            <dt>
              <Term k="mesh">메시</Term> 노드
            </dt>
            <dd className="num">
              {nodes.length ? `${nodes.length - offlineNodes.length} / ${nodes.length}` : '—'}
            </dd>
          </div>
        </dl>
      </header>

      <section className="scope-panel" aria-labelledby="scope-title">
        <div className="scope-head">
          <h2 id="scope-title">실시간 트래픽</h2>
          <p>
            세로축은 <Term k="throughput" /> 로그 눈금 · 채널을 누르면 켜고 끕니다
          </p>
          <Segmented
            label="보는 구간"
            value={windowMs}
            onChange={setWindowMs}
            options={[
              { value: 120_000, label: '2분' },
              { value: 600_000, label: '10분' },
            ]}
          />
        </div>
        <Scope
          windowMs={windowMs}
          series={series}
          channels={rows.map((r) => ({
            key: r.key,
            name: r.label,
            trace: r.trace,
          }))}
        />
      </section>

      <div className="dash-grid">
        <div className="dash-main">
          <section className="nodes" aria-label="공유기와 포트">
            {nodes.map((n) => (
              <button
                type="button"
                key={n.mac}
                className={`node ${nodeFilter === n.mac ? 'is-on' : ''} ${n.online ? '' : 'is-off'}`}
                onClick={() => setNodeFilter((f) => (f === n.mac ? 'all' : n.mac))}
                aria-pressed={nodeFilter === n.mac}
              >
                <span className="node-top">
                  <Pictogram kind="router" size={22} />
                  {n.controller ? <span className="node-role">컨트롤러</span> : <span className="node-role">에이전트</span>}
                </span>
                <span className="node-name">{n.name}</span>
                <span className="node-meta">
                  {n.model}
                  {n.model && ' · '}기기 <b className="num">{perNode.get(n.mac) ?? 0}</b>
                </span>
                <span className="node-meta node-uplink">
                  {n.controller ? '인터넷에 직접 연결' : `${n.upstream ? `${nodeName(n.upstream)}에 ` : ''}${n.backhaul}`}
                </span>
                {!n.online && <Status tone="bad">연결 끊김</Status>}
              </button>
            ))}
            <div className="ports">
              <p className="ports-title">메인 공유기 포트</p>
              <ul>
                {(ports.data ?? []).map((p) => (
                  <li key={`${p.type}${p.port}`} className={`port ${p.link ? 'is-up' : ''} ${p.type === 'wan' ? 'is-wan' : ''}`}>
                    <span className="port-jack" aria-hidden />
                    <span className="port-name">{p.type === 'wan' ? 'WAN' : `LAN ${p.port}`}</span>
                    <span className="port-link">{p.link ? linkLabel(p.link).replace(' 전이중', '') : '—'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="devices" aria-labelledby="devices-title">
            <div className="devices-head">
              <h2 id="devices-title">
                {nodeFilter === 'all' ? (todayUsage.data ? '오늘 많이 쓴 기기' : '접속 기기') : `${nodeName(nodeFilter)}에 연결된 기기`}
                <span className="num">{nodeFilter === 'all' ? '' : visible.length}</span>
              </h2>
              <Segmented
                label="공유기별 보기"
                value={nodeFilter}
                onChange={setNodeFilter}
                options={[{ value: 'all', label: '전체' }, ...nodes.map((n) => ({ value: n.mac, label: n.name }))]}
              />
            </div>
            {stationsError ? (
              <ErrorNotice error={stationsError} />
            ) : !stations ? (
              <Skeleton rows={6} />
            ) : (
              <ul className="cells">
                {visible.map((s) => {
                  const l = nameOfStation(s)
                  const used = usageOf(s)
                  const w = s.connection.wireless
                  const band = bandOf(w?.bss)
                  const tone = w ? rssiTone(w.rssi) : 'ok'
                  return (
                    <li key={s.mac}>
                      <button type="button" className={`cell ${isNew(l.firstSeen) ? 'is-new' : ''}`} onClick={() => navigate(`/devices/${s.mac.toUpperCase()}`)}>
                        <span className="cell-top">
                          <Pictogram kind={guessKind(l.alias ?? s.info.name, s.info.product_name)} size={24} />
                          {isNew(l.firstSeen) && <span className="cell-new">새 기기</span>}
                          <span className={`cell-band band-${band ?? 'wired'}`}>{w ? bandLabel[band ?? '']?.replace(' GHz', 'G') : '유선'}</span>
                        </span>
                        <span className="cell-name">{l.name}</span>
                        <span className="cell-meta num">
                          {w ? (
                            <>
                              <span className={`sig sig-${tone}`} aria-hidden>
                                <i />
                                <i />
                                <i />
                              </span>
                              {w.rssi} dBm
                            </>
                          ) : (
                            <>{s.connection.wired?.port.toUpperCase()}</>
                          )}
                          {used > 0 && <span className="cell-used">{formatBytes(used)}</span>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {nodeFilter === 'all' && stations && (
              <Link className="devices-more" to="/devices">
                접속 기기 {stations.length}대 모두 보기
              </Link>
            )}
          </section>
        </div>

        <aside className="events" aria-labelledby="events-title">
          <ServerAlerts events={alerts.data} />
          <div className="events-head">
            <h2 id="events-title">최근 이벤트</h2>
            <Link to="/logs">전체 로그</Link>
          </div>
          {logs.isLoading ? (
            <Skeleton rows={8} />
          ) : logs.isError ? (
            <p className="events-empty">로그를 불러오지 못했습니다.</p>
          ) : events.length === 0 ? (
            <p className="events-empty">기록된 이벤트가 없습니다.</p>
          ) : (
            <ol className="event-list">
              {events.map((e) => (
                <li key={e.id} className="event">
                  <time className="num" dateTime={e.time.toISOString?.() ?? ''}>
                    {Number.isNaN(e.time.getTime())
                      ? ''
                      : e.time.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}
                  </time>
                  <i style={{ background: kindMeta[e.kind].color }} title={kindMeta[e.kind].label} aria-hidden />
                  <p>
                    <span className="sr-only">{kindMeta[e.kind].label}: </span>
                    {e.text}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>

    </div>
  )
}
