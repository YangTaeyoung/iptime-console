import { useMemo, useState } from 'react'
import type { Station } from '../../api/types'
import { DataTable, Page, type Column } from '../../components/patterns'
import { Empty, ErrorNotice, Section, Segmented, Select, Skeleton, Status, Tag, TextInput } from '../../components/ui'
import { Pictogram, guessKind, kindLabel } from '../../components/Pictogram'
import { Term } from '../../components/Term'
import { Icon } from '../../components/icons'
import { useNavigate } from 'react-router-dom'
import { isNew, useDeviceLabels } from '../../lib/devices'
import { bandLabel, bandOf, formatBytes, formatDuration, rssiLabel, rssiTone } from '../../lib/format'
import { displayName, macKey, useLeases, useMeshNodes, useStationList } from './shared'
import './status.css'

type BandFilter = 'all' | 'wired' | '2g' | '5g' | '6g'

const bandTone: Record<string, 'yellow' | 'green' | 'blue'> = { '2g': 'yellow', '5g': 'green', '5g2': 'green', '6g': 'blue' }

function connKey(s: Station): string {
  return s.connection.type === 'wired' ? 'wired' : bandOf(s.connection.wireless?.bss) ?? ''
}

function totalBytes(s: Station): number {
  const c = s.connection.wireless ?? s.connection.wired
  return (c?.down_bytes ?? 0) + (c?.up_bytes ?? 0)
}

export default function Devices() {
  const stations = useStationList(15_000)
  const leases = useLeases()
  const { nodes, nameOf } = useMeshNodes()
  const [query, setQuery] = useState('')
  const [band, setBand] = useState<BandFilter>('all')
  const [node, setNode] = useState('all')
  const navigate = useNavigate()
  const { label } = useDeviceLabels()

  const leaseDesc = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of leases.data ?? []) if (l.desc) m.set(macKey(l.mac), l.desc)
    return m
  }, [leases.data])

  const list = stations.data ?? []
  const presentBands = new Set(list.map(connKey))
  const labelFor = (s: Station) => {
    const rn = displayName(s, leaseDesc.get(macKey(s.mac)))
    return label(s.mac, rn === s.mac ? null : rn)
  }
  const nameFor = (s: Station) => labelFor(s).name

  const q = query.trim().toLowerCase()
  const rows = list.filter((s) => {
    if (band !== 'all' && connKey(s) !== band && !(band === '5g' && connKey(s) === '5g2')) return false
    if (node !== 'all' && macKey(s.connection.upstream_mac) !== node) return false
    if (!q) return true
    const l = labelFor(s)
    const hay = [l.name, l.routerName, l.vendor, s.info.ip, s.mac, s.info.product_name, leaseDesc.get(macKey(s.mac))].join(' ').toLowerCase()
    return hay.includes(q)
  })

  const columns: Column<Station>[] = [
    {
      key: 'name',
      header: '이름',
      sort: (s) => nameFor(s),
      render: (s) => {
        const l = labelFor(s)
        const kind = guessKind(l.alias || s.info.name || leaseDesc.get(macKey(s.mac)), s.info.product_name)
        const name = l.name
        const desc = l.alias && l.routerName ? l.routerName : l.unnamed ? (l.vendor ? '이름 없음 · 별명을 붙여 보세요' : l.random ? '임의 MAC · 별명을 붙여 보세요' : null) : leaseDesc.get(macKey(s.mac))
        return (
          <div className="st-name">
            <span className="st-picto" title={kindLabel[kind]}>
              <Pictogram kind={kind} size={24} />
            </span>
            <div>
              <span className="cell-main">
                {name}
                {isNew(l.firstSeen) && (
                  <>
                    {' '}
                    <Tag tone="blue">새 기기</Tag>
                  </>
                )}
              </span>
              {desc && desc !== name && <span className="cell-sub">{desc}</span>}
            </div>
          </div>
        )
      },
    },
    {
      key: 'ip',
      header: 'IP',
      sort: (s) => s.info.ip.split('.').reduce((n, p) => n * 256 + Number(p), 0),
      render: (s) => <span className="num">{s.info.ip || '—'}</span>,
    },
    { key: 'mac', header: 'MAC', sort: (s) => s.mac, render: (s) => <span className="mono st-mac">{s.mac}</span> },
    {
      key: 'conn',
      header: '연결',
      sort: (s) => connKey(s),
      render: (s) => {
        if (s.connection.type === 'wired') {
          const w = s.connection.wired
          return <span className="num">유선 {w?.port ? w.port.toUpperCase() : ''}</span>
        }
        const b = bandOf(s.connection.wireless?.bss) ?? ''
        return <Tag tone={bandTone[b]}>{bandLabel[b] ?? s.connection.wireless?.bss ?? '무선'}</Tag>
      },
    },
    {
      key: 'node',
      header: '연결된 공유기',
      sort: (s) => nameOf(s.connection.upstream_mac),
      render: (s) => nameOf(s.connection.upstream_mac),
    },
    {
      key: 'rssi',
      header: '신호',
      align: 'right',
      sort: (s) => s.connection.wireless?.rssi ?? 1,
      render: (s) => {
        const w = s.connection.wireless
        if (!w) return <span className="cell-sub">—</span>
        return (
          <div className="st-signal">
            <span className="num">{w.rssi} dBm</span>
            <Status tone={rssiTone(w.rssi)}>{rssiLabel(w.rssi)}</Status>
          </div>
        )
      },
    },
    {
      key: 'speed',
      header: '링크 속도',
      align: 'right',
      sort: (s) => s.connection.wireless?.down_speed ?? s.connection.wired?.link ?? 0,
      render: (s) => {
        const w = s.connection.wireless
        if (w)
          return (
            <span className="num">
              ↓{w.down_speed} / ↑{w.up_speed} Mbps
            </span>
          )
        const l = s.connection.wired?.link
        return <span className="num">{l ? `${l >= 1000 ? `${l / 1000} G` : `${l} M`}bps` : '—'}</span>
      },
    },
    {
      key: 'bytes',
      header: '누적 트래픽',
      align: 'right',
      sort: totalBytes,
      render: (s) => {
        const c = s.connection.wireless ?? s.connection.wired
        return (
          <span className="num st-bytes">
            ↓{formatBytes(c?.down_bytes)}
            <span className="cell-sub">↑{formatBytes(c?.up_bytes)}</span>
          </span>
        )
      },
    },
    {
      key: 'dur',
      header: '연결 시간',
      align: 'right',
      sort: (s) => s.connection.wireless?.duration ?? -1,
      render: (s) => <span className="num">{s.connection.wireless ? formatDuration(s.connection.wireless.duration) : '—'}</span>,
    },
  ]

  const bandOptions: { value: BandFilter; label: string }[] = [
    { value: 'all', label: '전체' },
    ...(presentBands.has('wired') ? [{ value: 'wired' as const, label: '유선' }] : []),
    ...(['2g', '5g', '6g'] as const).filter((b) => presentBands.has(b) || (b === '5g' && presentBands.has('5g2'))).map((b) => ({ value: b, label: bandLabel[b] })),
  ]

  const wired = list.filter((s) => s.connection.type === 'wired').length

  return (
    <Page
      title="접속 기기"
      description="공유기와 메시 노드에 연결된 모든 기기입니다. 15초마다 새로 고칩니다. 행을 누르면 기기 상세로 갑니다. 이름이 없는 기기는 상세에서 별명을 붙일 수 있습니다."
    >
      <Section
        flush
        title={stations.data ? `${list.length}대 접속 중` : '접속 기기'}
        description={
          stations.data ? (
            <>
              무선 {list.length - wired}대 · 유선 {wired}대 · <Term k="rssi">신호</Term>는 0 에 가까울수록 강하고,{' '}
              <Term k="linkSpeed">링크 속도</Term>는 연결된 최대 속도입니다.
            </>
          ) : undefined
        }
      >
        <div className="st-toolbar">
          <TextInput
            className="st-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름 · IP · MAC 검색"
            aria-label="기기 검색"
            suffix={<Icon name="search" />}
          />
          <Segmented<BandFilter> label="연결 대역" value={band} onChange={setBand} options={bandOptions} />
          {nodes.length > 1 && (
            <Select
              aria-label="연결된 공유기"
              value={node}
              onChange={(e) => setNode(e.target.value)}
              options={[{ value: 'all', label: '모든 공유기' }, ...nodes.map((n) => ({ value: n.mac, label: n.name }))]}
            />
          )}
        </div>
        {stations.isLoading ? (
          <Skeleton rows={8} />
        ) : stations.isError ? (
          <ErrorNotice error={stations.error} onRetry={() => stations.refetch()} />
        ) : (
          <DataTable
            rows={rows}
            columns={columns}
            rowKey={(s) => s.mac}
            onRowClick={(s) => navigate(`/devices/${s.mac.toUpperCase()}`)}
            initialSort={{ key: 'name', dir: 'asc' }}
            dense
            empty={
              list.length ? (
                <Empty title="조건에 맞는 기기가 없습니다.">검색어를 지우거나 필터를 전체로 바꿔 보세요.</Empty>
              ) : (
                <Empty title="접속한 기기가 없습니다.">기기를 와이파이나 랜선으로 연결하면 여기에 나타납니다.</Empty>
              )
            }
          />
        )}
      </Section>
    </Page>
  )
}
