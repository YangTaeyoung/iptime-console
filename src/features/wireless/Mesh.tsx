import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { describeError, rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, Page } from '../../components/patterns'
import {
  Button,
  Checkbox,
  Dialog,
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
} from '../../components/ui'
import { toast } from '../../components/toast'
import { deepEqual } from '../../lib/obj'
import { formatBytes, formatDuration } from '../../lib/format'
import {
  BandMark,
  ConfirmLines,
  bandName,
  bandOrder,
  useCallsConfig,
  useMeshConfig,
  type MeshConfig,
  type MeshGlobal,
  type MeshWifi,
  type RpcCall,
} from './shared'
import './wireless.css'
import { Term } from '../../components/Term'

interface MeshRadio {
  band: string
  channel: number
  channel_width: number
  current_channel_width: number
  max_channel_width: number
  current_channel: string
  tx_power: number
  max_sta: number
}

interface MeshPortStat {
  port: number
  link: number
  up_bytes: number
  down_bytes: number
}

interface MeshNode {
  mac: string
  nickname?: string
  product_id?: string
  product_name?: string
  ip?: string
  version?: string
  latest_version?: string
  connection?: string
  link?: number
  port?: number
  upstream_agent_port?: number
  upstream_mac?: string
  near_agent_rssi?: string
  status?: string
  'apcp-status'?: string
  'config-bh'?: string
  'current-bh'?: string
  distance?: number
  node_exist?: number
  connected_time?: number
  firmware?: string
  up_bytes?: number
  down_bytes?: number
  radioband?: MeshRadio[]
  port_stat?: MeshPortStat[]
  wps?: { status?: string }
}

interface MeshTopology {
  controller?: MeshNode[]
  agent?: MeshNode[]
}

interface MeshInfo {
  active: boolean
  role: string
  info: { band: string; count: number }[]
}

interface TreeRow {
  node: MeshNode
  role: 'controller' | 'agent'
  depth: number
  parent?: MeshNode
}

const ZERO_MAC = '00:00:00:00:00:00'

function nodeName(n: MeshNode | undefined): string {
  if (!n) return '알 수 없는 공유기'
  return n.nickname?.trim() || n.product_name || n.mac
}

function isOnline(n: MeshNode, role: 'controller' | 'agent'): boolean {
  if (role === 'controller') return true
  if (n.node_exist === 0) return false
  if (n['apcp-status'] && n['apcp-status'].toUpperCase() !== 'OK') return false
  return true
}

function isWired(n: MeshNode): boolean {
  return (n.connection ?? '').toUpperCase() === 'WIRED'
}

function speedLabel(mbps: number | undefined): string {
  if (!mbps) return '연결 없음'
  return mbps >= 1000 ? `${mbps / 1000} Gbps` : `${mbps} Mbps`
}

function backhaulText(n: MeshNode): string {
  if (isWired(n)) return `유선 ${speedLabel(n.link)}`
  const r = Number(n.near_agent_rssi)
  return r ? `무선 · 신호 ${r} dBm` : `무선${n.connection ? ` (${n.connection})` : ''}`
}

function portLabel(p: number): string {
  return p === 65537 ? 'WAN' : `포트 ${p}`
}

function buildTree(t: MeshTopology | undefined): TreeRow[] {
  if (!t) return []
  const ctrls = t.controller ?? []
  const agents = t.agent ?? []
  const rows: TreeRow[] = []
  const seen = new Set<string>()
  const norm = (m: string | undefined) => (m ?? '').toUpperCase()
  const walk = (n: MeshNode, role: 'controller' | 'agent', depth: number, parent?: MeshNode) => {
    if (seen.has(norm(n.mac))) return
    seen.add(norm(n.mac))
    rows.push({ node: n, role, depth, parent })
    agents
      .filter((a) => norm(a.upstream_mac) === norm(n.mac))
      .sort((a, b) => nodeName(a).localeCompare(nodeName(b), 'ko'))
      .forEach((a) => walk(a, 'agent', depth + 1, n))
  }
  ctrls.forEach((c) => walk(c, 'controller', 0))
  agents.forEach((a) => {
    if (!seen.has(norm(a.mac))) walk(a, 'agent', 1, undefined)
  })
  return rows
}

export default function Mesh() {
  const cfgQ = useMeshConfig()
  const infoQ = useRpc<MeshInfo>('easymesh/info', undefined, { refetchInterval: 30_000 })
  const topoQ = useRpc<MeshTopology>('easymesh/show/agent', undefined, { refetchInterval: 30_000 })
  const g = cfgQ.data?.global
  const rows = useMemo(() => buildTree(topoQ.data), [topoQ.data])
  const agents = rows.filter((r) => r.role === 'agent')
  const online = agents.filter((r) => isOnline(r.node, r.role)).length

  return (
    <Page
      title="EasyMesh"
      description="여러 공유기를 하나의 무선으로 묶는 메시 구성을 보고 설정합니다."
      actions={
        <Button size="s" onClick={() => (topoQ.refetch(), infoQ.refetch(), cfgQ.refetch())}>
          지금 갱신
        </Button>
      }
    >
      <Section flush title={<><Term k="mesh">메시</Term> 사용</>}>
        {cfgQ.isLoading ? (
          <Skeleton rows={2} />
        ) : cfgQ.isError ? (
          <ErrorNotice error={cfgQ.error} onRetry={() => cfgQ.refetch()} />
        ) : g ? (
          <MeshPower cfg={cfgQ.data!} agentCount={agents.length} onlineCount={online} info={infoQ.data} />
        ) : null}
      </Section>

      <Section
        flush
        title="연결 구성"
        description="어느 공유기가 어디에 연결된지 보여 줍니다. 실선은 유선, 점선은 무선 연결입니다. 30초마다 새로 읽습니다."
      >
        {topoQ.isLoading ? (
          <Skeleton rows={4} />
        ) : topoQ.isError ? (
          <ErrorNotice error={topoQ.error} onRetry={() => topoQ.refetch()} />
        ) : !rows.length ? (
          <Empty title="메시에 묶인 공유기가 없습니다.">메시를 켜고 에이전트 공유기를 연결하면 여기에 나타납니다.</Empty>
        ) : (
          <Topology rows={rows} />
        )}
      </Section>

      {rows.length > 0 && (
        <Section flush title="공유기별 상세">
          <div className="wl-nodes">
            {rows.map((r) => (
              <NodeCard key={r.node.mac} row={r} />
            ))}
          </div>
        </Section>
      )}

      {g && g.enable && g.role === 'controller' && <MeshAdvanced />}
      {g && g.role === 'agent' && (
        <Notice tone="info" title="이 공유기는 에이전트입니다.">
          <p>메시 설정은 컨트롤러 공유기의 관리 화면에서 바꿉니다.</p>
        </Notice>
      )}
    </Page>
  )
}

/* ---------- 메시 켜기·끄기 ---------- */

function MeshPower({
  cfg,
  agentCount,
  onlineCount,
  info,
}: {
  cfg: MeshConfig
  agentCount: number
  onlineCount: number
  info: MeshInfo | undefined
}) {
  const qc = useQueryClient()
  const g = cfg.global
  const [asking, setAsking] = useState<boolean | null>(null)
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)

  const apply = async (enable: boolean) => {
    setBusy(true)
    try {
      const params: { global: { enable: boolean }; wifi_all?: MeshWifi[] } = { global: { enable } }
      if (enable)
        params.wifi_all = cfg.wifi_all.map((w) => ({
          type: w.type,
          enable: w.enable,
          hide: w.hide,
          access: w.access,
          authenc: w.authenc,
          ssid: w.ssid,
          password: w.authenc === 'open_none' ? '' : w.password,
        }))
      await rpc('easymesh/config', params)
      toast('적용했습니다. 공유기가 다시 시작됩니다. 1~2분 뒤 이 화면을 새로 고치세요.')
      setAsking(null)
      qc.invalidateQueries({ queryKey: ['rpc', 'easymesh/config'] })
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  const counts = [...(info?.info ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band))

  return (
    <>
      <div className="wl-grid">
        <div className="wl-cell">
          <div className="wl-cell-head">
            메시
            <Status tone={g.enable ? 'ok' : 'idle'}>{g.enable ? '켜짐' : '꺼짐'}</Status>
          </div>
          <p className="wl-big">
            {g.role === 'controller' ? <Term k="controller">컨트롤러</Term> : g.role === 'agent' ? '에이전트' : g.role}
          </p>
          <div>
            <Switch
              checked={g.enable}
              disabled={busy}
              onChange={(v) => {
                setAck(false)
                setAsking(v)
              }}
              label={g.enable ? '메시 끄기' : '메시 켜기'}
            />
          </div>
        </div>
        <div className="wl-cell">
          <div className="wl-cell-head">
            <Term k="agent">에이전트</Term>
          </div>
          <p className="wl-big">
            {onlineCount}
            <small>/ {agentCount}대 연결됨</small>
          </p>
          <Status tone={agentCount === 0 ? 'idle' : onlineCount === agentCount ? 'ok' : 'warn'}>
            {agentCount === 0 ? '없음' : onlineCount === agentCount ? '모두 연결됨' : `${agentCount - onlineCount}대 끊김`}
          </Status>
        </div>
        {counts.length > 0 && (
          <div className="wl-cell">
            <div className="wl-cell-head">대역별 메시 공유기 수</div>
            <dl className="wl-facts">
              {counts.map((c) => (
                <FactPair
                  key={c.band}
                  k={
                    <span className="wl-band-title">
                      <BandMark band={c.band} />
                      {bandName[c.band] ?? c.band}
                    </span>
                  }
                  v={`${c.count}대`}
                />
              ))}
            </dl>
          </div>
        )}
      </div>
      <p className="wl-muted">
        메시가 켜져 있으면 무선 이름과 암호는 <Link to="/wireless">무선 네트워크</Link>에서 바꾸고, 메시에 묶인 모든 공유기에 같이 적용됩니다.
      </p>

      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking ? '메시를 켤까요?' : '메시를 끌까요?'}
        tone="danger"
        actions={
          <>
            <Button onClick={() => setAsking(null)}>취소</Button>
            <Button tone="danger" busy={busy} disabled={!ack} onClick={() => asking !== null && apply(asking)}>
              {asking ? '메시 켜고 재시작' : '메시 끄고 재시작'}
            </Button>
          </>
        }
      >
        <ConfirmLines
          lines={
            asking
              ? [
                  '이 공유기가 다시 시작됩니다. 재시작하는 동안 인터넷과 이 콘솔 접속이 모두 끊깁니다.',
                  '다시 켜진 뒤 에이전트 공유기를 연결해야 메시가 동작합니다.',
                ]
              : [
                  <>
                    <strong>에이전트 {agentCount}대와의 메시 연결이 끊깁니다.</strong> 에이전트 공유기에 연결돼 있던 기기는 인터넷을 쓰지 못할 수 있습니다.
                  </>,
                  '이 공유기가 다시 시작됩니다. 재시작하는 동안 인터넷과 이 콘솔 접속이 모두 끊깁니다.',
                  '다시 켜려면 메시를 켜고 에이전트를 새로 연결해야 할 수 있습니다.',
                ]
          }
        />
        <div className="mt-2">
          <Checkbox checked={ack} onChange={setAck} label="공유기가 재시작되고 연결이 끊긴다는 것을 이해했습니다." />
        </div>
      </Dialog>
    </>
  )
}

function FactPair({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  )
}

/* ---------- 토폴로지 ---------- */

function Topology({ rows }: { rows: TreeRow[] }) {
  return (
    <div className="wl-topo" role="list">
      {rows.map((r) => {
        const n = r.node
        const on = isOnline(n, r.role)
        return (
          <div key={n.mac} className="wl-topo-row" role="listitem">
            <div className="wl-topo-indent" style={{ paddingLeft: `calc(${Math.max(0, r.depth - 1)} * 32px)` }}>
              {r.depth > 0 && <span className={`wl-topo-elbow ${isWired(n) ? '' : 'is-wireless'}`} aria-hidden />}
              <span className={`wl-node-square ${r.role === 'agent' ? 'is-agent' : ''} ${on ? '' : 'is-off'}`} aria-hidden />
              <span className="wl-topo-name">
                <strong>{nodeName(n)}</strong>
                <span>
                  {r.role === 'controller' ? '컨트롤러' : '에이전트'} · {n.product_name ?? n.product_id ?? '—'} · <span className="num">{n.ip ?? '—'}</span>
                </span>
              </span>
            </div>
            <div className="wl-topo-link">
              {r.depth > 0 && (
                <>
                  <span>{backhaulText(n)}</span>
                  {isWired(n) && n.upstream_agent_port != null && n.port != null && (
                    <span className="wl-muted">
                      {nodeName(r.parent)} {portLabel(n.upstream_agent_port)} — 이 공유기 {portLabel(n.port)}
                    </span>
                  )}
                </>
              )}
              <Status tone={on ? 'ok' : 'bad'}>{on ? '연결됨' : '끊김'}</Status>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function NodeCard({ row }: { row: TreeRow }) {
  const n = row.node
  const on = isOnline(n, row.role)
  const radios = [...(n.radioband ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band))
  const ports = [...(n.port_stat ?? [])].sort((a, b) => a.port - b.port)
  const newer = n.latest_version && n.version && n.latest_version !== n.version
  return (
    <article className="wl-node">
      <div className="wl-node-head">
        <div>
          <p className="wl-node-title">
            <span className={`wl-node-square ${row.role === 'agent' ? 'is-agent' : ''} ${on ? '' : 'is-off'}`} aria-hidden />
            {nodeName(n)}
          </p>
          <p className="wl-node-sub">
            {n.product_name ?? n.product_id} · <span className="num">{n.ip ?? '—'}</span> · <span className="mono">{n.mac}</span>
          </p>
        </div>
        <div className="form-stack" style={{ gap: 'var(--s-1)', justifyItems: 'end' }}>
          <Tag tone={row.role === 'controller' ? 'blue' : undefined}>{row.role === 'controller' ? '컨트롤러' : '에이전트'}</Tag>
          <Status tone={on ? 'ok' : 'bad'}>{on ? '연결됨' : '끊김'}</Status>
        </div>
      </div>

      <dl className="wl-facts">
        <FactPair k="펌웨어" v={<>{n.version ?? '—'} {newer && <Tag tone="yellow">새 버전 {n.latest_version}</Tag>}</>} />
        {row.role === 'agent' && (
          <>
            <FactPair k="상위 공유기" v={n.upstream_mac && n.upstream_mac !== ZERO_MAC ? nodeName(row.parent) : '—'} />
            <FactPair k="연결" v={backhaulText(n)} />
            {isWired(n) && n.port != null && n.upstream_agent_port != null && (
              <FactPair k="연결 포트" v={`상위 ${portLabel(n.upstream_agent_port)} — 이 공유기 ${portLabel(n.port)}`} />
            )}
            {(n['config-bh'] || n['current-bh']) && (
              <FactPair k="백홀 설정 / 지금" v={`${n['config-bh'] ?? '—'} / ${n['current-bh'] ?? '—'}`} />
            )}
            {n.distance != null && <FactPair k="컨트롤러까지" v={`${n.distance}단계`} />}
            {(n.up_bytes != null || n.down_bytes != null) && (
              <FactPair k="상위 연결 누적" v={<span className="num">다운로드 {formatBytes(n.down_bytes)} · 업로드 {formatBytes(n.up_bytes)}</span>} />
            )}
          </>
        )}
        {row.role === 'controller' && n.connected_time != null && (
          <FactPair k="메시 동작 시간" v={formatDuration(n.connected_time)} />
        )}
        {n.wps?.status && n.wps.status !== 'idle' && <FactPair k="WPS" v={n.wps.status} />}
        {n.status && <FactPair k="상태 코드" v={<span className="mono">{n.status}</span>} />}
      </dl>

      {radios.length > 0 && (
        <div>
          <p className="wl-node-label">무선</p>
          <div className="wl-radios">
            {radios.map((r) => (
              <div key={r.band} className="wl-radio">
                <span className="wl-band-title">
                  <BandMark band={r.band} />
                  <strong>{bandName[r.band] ?? r.band}</strong>
                </span>
                <span>
                  채널 <strong>{r.current_channel || '—'}</strong>
                  {r.channel === 0 && <span className="wl-muted"> (자동)</span>} · {r.current_channel_width} MHz
                  {r.max_channel_width && r.max_channel_width !== r.current_channel_width ? <span className="wl-muted"> / 최대 {r.max_channel_width}</span> : null}
                </span>
                <span className="wl-muted">출력 {r.tx_power}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {ports.length > 0 && (
        <div>
          <p className="wl-node-label">유선 포트</p>
          <div className="wl-ports">
            {ports.map((p) => {
              const uplink = row.role === 'agent' && isWired(n) && n.port === p.port
              return (
                <div
                  key={p.port}
                  className={`wl-port ${p.link ? 'is-up' : 'is-down'} ${uplink ? 'is-uplink' : ''}`}
                  title={p.link ? `다운로드 ${formatBytes(p.down_bytes)} · 업로드 ${formatBytes(p.up_bytes)}` : undefined}
                >
                  <b>{portLabel(p.port)}</b>
                  <span>{p.link ? speedLabel(p.link) : '연결 없음'}</span>
                  {uplink && <span className="wl-muted">상위 연결</span>}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </article>
  )
}

/* ---------- 메시 고급 설정 ---------- */

type GlobalKey = 'syncauth' | 'bh_wired_lock' | 'bh_sae' | 'steering_level' | 'density_control' | 'auto_reboot' | 'ft_band'
const GLOBAL_KEYS: GlobalKey[] = ['syncauth', 'bh_sae', 'bh_wired_lock', 'steering_level', 'density_control', 'ft_band', 'auto_reboot']

const DAYS: { v: string; label: string }[] = [
  { v: 'sun', label: '일' },
  { v: 'mon', label: '월' },
  { v: 'tue', label: '화' },
  { v: 'wed', label: '수' },
  { v: 'thu', label: '목' },
  { v: 'fri', label: '금' },
  { v: 'sat', label: '토' },
]

function advancedCalls(d: MeshConfig, o: MeshConfig): RpcCall[] {
  return GLOBAL_KEYS.filter((k) => !deepEqual(d.global[k], o.global[k])).map((k) => ({
    method: 'easymesh/config',
    params: { global: { [k]: d.global[k] } },
  }))
}

function advancedValidate(d: MeshConfig): string | null {
  const ar = d.global.auto_reboot
  if (ar?.enable && !ar.day.length) return '자동 재시작 요일을 하나 이상 고르세요.'
  return null
}

function MeshAdvanced() {
  const cfg = useCallsConfig<MeshConfig>('easymesh/config', {
    toCalls: advancedCalls,
    validate: advancedValidate,
    invalidate: ['easymesh/show/agent', 'easymesh/info'],
    successMessage: '메시 설정을 저장했습니다.',
  })
  return (
    <Section title="메시 동작" description="에이전트와 기기를 메시에 어떻게 붙일지 정합니다. 항목마다 따로 저장됩니다.">
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) => {
          if (advancedValidate(d)) return null
          const dc = d.global.density_control
          if (dc && dc.enable && dc.rssi >= -70 && !deepEqual(dc, o.global.density_control))
            return (
              <ConfirmLines
                lines={[
                  `차단 신호 세기를 ${dc.rssi} dBm 으로 높게 잡으면 조금만 멀어져도 기기 연결이 자주 끊길 수 있습니다.`,
                  '계속할까요?',
                ]}
              />
            )
          return null
        }}
      >
        {(d, c) => <AdvancedFields g={d.global} bands={d.wifi_band.map((b) => b.band)} set={(k, v) => c.set(['global', k], v)} />}
      </ConfigForm>
    </Section>
  )
}

function AdvancedFields({
  g,
  bands,
  set,
}: {
  g: MeshGlobal
  bands: string[]
  set: (k: keyof MeshGlobal, v: unknown) => void
}) {
  const dc = g.density_control
  const ar = g.auto_reboot
  const ft = g.ft_band ?? []
  return (
    <>
      <Field inline label="관리자 계정 동기화" hint="에이전트 공유기의 관리자 계정을 이 공유기와 같게 맞춥니다.">
        <Switch checked={g.syncauth} onChange={(v) => set('syncauth', v)} label={g.syncauth ? '사용' : '사용 안 함'} />
      </Field>
      <Field inline label={<><Term k="backhaul">백홀</Term> 보안 강화</>} hint="공유기끼리 잇는 연결(백홀)의 보안을 강화합니다.">
        <Switch checked={g.bh_sae} onChange={(v) => set('bh_sae', v)} label={g.bh_sae ? '사용' : '사용 안 함'} />
      </Field>
      <Field inline label="유선 백홀 고정" hint="유선으로 연결된 에이전트가 무선 연결로 바뀌지 않도록 고정합니다.">
        <Switch checked={g.bh_wired_lock} onChange={(v) => set('bh_wired_lock', v)} label={g.bh_wired_lock ? '사용' : '사용 안 함'} />
      </Field>
      {g.steering_level != null && (
        <Field inline label={<Term k="steering">스티어링 레벨</Term>} hint="1~10 단계. 기기를 더 알맞은 공유기·대역으로 옮기는 동작의 단계입니다.">
          <div className="wl-range">
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={g.steering_level}
              onChange={(e) => set('steering_level', Number(e.target.value))}
              aria-label="스티어링 레벨"
            />
            <output className="num">레벨 {g.steering_level}</output>
          </div>
        </Field>
      )}
      {dc && (
        <Field
          inline
          label="메시 밀집 구성"
          hint={dc.enable ? `신호가 ${dc.rssi} dBm 이하인 기기는 연결을 막습니다. 공유기가 가까이 모여 있을 때 기기가 먼 공유기에 매달리지 않게 합니다.` : '공유기가 가까이 모여 있을 때, 신호가 약한 기기의 연결을 막습니다.'}
        >
          <div className="form-stack" style={{ gap: 'var(--s-2)' }}>
            <Switch checked={dc.enable} onChange={(v) => set('density_control', { ...dc, enable: v })} label={dc.enable ? '사용' : '사용 안 함'} />
            {dc.enable && (
              <div className="wl-range">
                <input
                  type="range"
                  min={-100}
                  max={-40}
                  step={1}
                  value={dc.rssi}
                  onChange={(e) => set('density_control', { ...dc, rssi: Number(e.target.value) })}
                  aria-label="차단 신호 세기"
                />
                <output className="num">{dc.rssi} dBm</output>
              </div>
            )}
          </div>
        </Field>
      )}
      {g.ft_band && (
        <Field inline label={<Term k="roaming">802.11r (빠른 로밍)</Term>} hint="고른 대역에서 기기가 공유기 사이를 옮길 때 다시 인증하는 시간을 줄입니다. 오래된 기기는 접속이 불안정해질 수 있습니다.">
          <div className="wl-days">
            {[...bands]
              .sort((a, b) => bandOrder(a) - bandOrder(b))
              .map((b) => (
                <Checkbox
                  key={b}
                  checked={ft.includes(b)}
                  onChange={(v) => set('ft_band', v ? [...ft, b] : ft.filter((x) => x !== b))}
                  label={bandName[b] ?? b}
                />
              ))}
          </div>
        </Field>
      )}
      {ar && (
        <Field inline label="자동 재시작" hint={ar.enable ? '정한 요일·시각에 메시 공유기를 다시 시작합니다.' : undefined}>
          <div className="form-stack" style={{ gap: 'var(--s-3)' }}>
            <Switch checked={ar.enable} onChange={(v) => set('auto_reboot', { ...ar, enable: v })} label={ar.enable ? '사용' : '사용 안 함'} />
            {ar.enable && (
              <>
                <div className="wl-days" role="group" aria-label="요일">
                  {DAYS.map((x) => (
                    <Checkbox
                      key={x.v}
                      checked={ar.day.includes(x.v)}
                      onChange={(v) => set('auto_reboot', { ...ar, day: v ? DAYS.map((y) => y.v).filter((y) => y === x.v || ar.day.includes(y)) : ar.day.filter((y) => y !== x.v) })}
                      label={x.label}
                    />
                  ))}
                </div>
                <div className="wl-inline">
                  <Select
                    value={ar.hour}
                    onChange={(e) => set('auto_reboot', { ...ar, hour: Number(e.target.value) })}
                    options={Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${h}시` }))}
                    aria-label="시"
                  />
                  <Select
                    value={ar.min}
                    onChange={(e) => set('auto_reboot', { ...ar, min: Number(e.target.value) })}
                    options={Array.from({ length: 60 }, (_, m) => ({ value: m, label: `${m}분` }))}
                    aria-label="분"
                  />
                </div>
                <Checkbox
                  checked={ar.seq_reboot}
                  onChange={(v) => set('auto_reboot', { ...ar, seq_reboot: v })}
                  label="순차적으로 재시작 (에이전트를 한 대씩 차례로)"
                />
                <Checkbox
                  checked={ar.controller_reboot}
                  onChange={(v) => set('auto_reboot', { ...ar, controller_reboot: v })}
                  label="컨트롤러(이 공유기)도 재시작"
                />
              </>
            )}
          </div>
        </Field>
      )}
    </>
  )
}
