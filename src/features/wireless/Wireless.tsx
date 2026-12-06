import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { describeError, rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ActionButton, ConfigForm, DataTable, Page } from '../../components/patterns'
import {
  Button,
  Checkbox,
  Drawer,
  Empty,
  ErrorNotice,
  Field,
  KeyValue,
  Notice,
  Section,
  Segmented,
  Select,
  Skeleton,
  Status,
  Switch,
  Tag,
  TextInput,
  type StatusTone,
} from '../../components/ui'
import { Icon } from '../../components/icons'
import { toast } from '../../components/toast'
import { deepEqual } from '../../lib/obj'
import {
  BandTitle,
  ConfirmLines,
  PasswordInput,
  authLabel,
  bandName,
  bandOrder,
  bandSeries,
  channelFreq,
  channelLabel,
  dfsLabel,
  isOpenAuth,
  passwordError,
  primaryChannel,
  ssidError,
  useCallsConfig,
  useMeshActive,
  type BandInfo,
  type BandShow,
  type BssShow,
  type MeshConfig,
  type MeshWifi,
  type MeshWifiBand,
  type RpcCall,
  type WirelessInfo,
} from './shared'
import './wireless.css'
import { Term } from '../../components/Term'
import { WifiShareButton } from '../../components/WifiQr'
import { CONSOLE_HOST } from '../../lib/console'

const DISCONNECT_NOTE =
  `${CONSOLE_HOST}가 유선으로 연결돼 있으면 콘솔 접속은 유지됩니다. 지금 이 화면을 보는 기기가 집 와이파이에 연결돼 있다면 그 기기도 잠시 끊깁니다.`

export default function Wireless() {
  const mesh = useMeshActive()
  return (
    <Page
      title="무선 네트워크"
      description="대역별 무선 상태, 무선 이름과 암호, 채널과 출력을 관리합니다."
    >
      <RadioStatus />
      {mesh.loading ? (
        <Skeleton rows={6} />
      ) : mesh.error ? (
        <ErrorNotice error={mesh.error} />
      ) : mesh.active ? (
        <MeshWifiSection />
      ) : (
        <StandaloneNetworks />
      )}
      {mesh.active !== undefined && !mesh.error && <BandSettings editable={!mesh.active} />}
    </Page>
  )
}

/* ================= 지금 상태 + 채널 검색 ================= */

const suspendedReason: Record<string, string> = {
  wifi_switch: '무선 스위치로 꺼짐',
  scheduler: '무선 사용 제한 시간',
}

function radioTone(b: BandInfo): { tone: StatusTone; text: string } {
  if (!b.activated) return { tone: 'idle', text: '꺼짐' }
  if (b.suspended) return { tone: 'warn', text: `중단됨${b.suspended_reason ? ` · ${suspendedReason[b.suspended_reason] ?? b.suspended_reason}` : ''}` }
  if (b.dfs_status === 'silence') return { tone: 'warn', text: `레이더 확인 중 · ${b.dfs_wait}초 남음` }
  if (b.dfs_status === 'switching') return { tone: 'warn', text: 'DFS 채널 이동 중' }
  if (b.scanning) return { tone: 'info', text: '채널 검색 중' }
  return { tone: 'ok', text: '동작 중' }
}

function RadioStatus() {
  const q = useRpc<BandInfo[]>('wireless/band/info', undefined, { refetchInterval: 10_000 })
  const [scanBand, setScanBand] = useState<BandInfo | null>(null)
  const bands = useMemo(() => [...(q.data ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band)), [q.data])

  return (
    <Section flush title="지금 상태" description="이 공유기의 대역별 무선 동작입니다. 10초마다 새로 읽습니다.">
      {q.isLoading ? (
        <Skeleton rows={3} />
      ) : q.isError ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : !bands.length ? (
        <Empty title="무선 대역 정보가 없습니다.">공유기가 무선 대역을 알려 주지 않았습니다. 잠시 뒤 다시 확인하세요.</Empty>
      ) : (
        <div className="wl-grid">
          {bands.map((b) => {
            const st = radioTone(b)
            const p = primaryChannel(b.channel)
            const blocked = b.dfs_status === 'silence' || b.dfs_status === 'switching'
            return (
              <div key={b.band} className="wl-cell">
                <div className="wl-cell-head">
                  <BandTitle band={b.band} />
                  <Status tone={st.tone}>{st.text}</Status>
                </div>
                <p className="wl-big">
                  {p != null && p > 0 ? `채널 ${p}` : '채널 —'}
                  <small>{b.bandwidth} MHz</small>
                </p>
                <dl className="wl-facts">
                  <dt>주파수</dt>
                  <dd>{p ? channelFreq(b.band, p) : '—'}</dd>
                  <dt>
                    <Term k="dfs">DFS</Term>
                  </dt>
                  <dd>{dfsLabel[b.dfs_status] ?? b.dfs_status}</dd>
                </dl>
                <div>
                  <Button size="s" onClick={() => setScanBand(b)} disabled={blocked || !b.activated} title={blocked ? 'DFS 상태에서는 채널을 검색할 수 없습니다.' : undefined}>
                    <Icon name="search" />
                    주변 채널 검색
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <ScanDrawer band={scanBand} onClose={() => setScanBand(null)} />
    </Section>
  )
}

interface ChannelScanRow {
  channel: string
  best_channel?: boolean
  ssid?: string[]
}

function ScanDrawer({ band, onClose }: { band: BandInfo | null; onClose: () => void }) {
  const [rows, setRows] = useState<ChannelScanRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const run = async (b: string) => {
    setBusy(true)
    setError(null)
    setRows(null)
    try {
      const r = await rpc<ChannelScanRow[] | null>('wireless/channel/scan', b)
      const list = [...(r ?? [])]
      const best = list.findIndex((x) => x.best_channel)
      if (best > 0) list.unshift(...list.splice(best, 1))
      setRows(list)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const maxAp = Math.max(1, ...(rows ?? []).map((r) => new Set(r.ssid ?? []).size))
  const color = band ? bandSeries[band.band] : 'var(--ink)'

  return (
    <Drawer
      open={!!band}
      onClose={() => {
        setRows(null)
        setError(null)
        onClose()
      }}
      title={band ? `${bandName[band.band] ?? band.band} 주변 채널` : ''}
      footer={
        band && (
          <Button tone="primary" busy={busy} onClick={() => run(band.band)}>
            {rows ? '다시 검색' : '검색 시작'}
          </Button>
        )
      }
    >
      <div className="form-stack">
        <p className="wl-muted">
          주변 공유기(AP)가 어느 채널을 쓰는지 살펴보고 가장 한산한 채널을 알려 줍니다. 검색은 몇 초 걸리며, 설정은 바뀌지 않습니다.
        </p>
        {busy && <Skeleton rows={6} />}
        {!!error && <ErrorNotice error={error} onRetry={() => band && run(band.band)} />}
        {rows && !rows.length && <Empty title="검색 결과가 없습니다.">잠시 뒤 다시 검색해 보세요.</Empty>}
        {rows && rows.length > 0 && band && (
          <DataTable
            dense
            rows={rows}
            rowKey={(r) => r.channel}
            columns={[
              {
                key: 'ch',
                header: '채널',
                width: '120px',
                render: (r) => {
                  const p = primaryChannel(r.channel)
                  return (
                    <div>
                      <strong className="num">{p ?? r.channel}</strong>
                      {r.best_channel && (
                        <>
                          {' '}
                          <Tag tone="green">가장 한산</Tag>
                        </>
                      )}
                      <div className="wl-muted num">{p ? channelFreq(band.band, p) : ''}</div>
                    </div>
                  )
                },
              },
              {
                key: 'ap',
                header: '주변 AP',
                render: (r) => {
                  const names = [...new Set(r.ssid ?? [])]
                  return (
                    <div className="form-stack" style={{ gap: 'var(--s-1)' }}>
                      <div className="wl-inline">
                        <span className="num">{names.length}개</span>
                        <span className="wl-scan-bar" aria-hidden>
                          <span style={{ width: `${(names.length / maxAp) * 100}%`, background: color }} />
                        </span>
                      </div>
                      {names.length > 0 && <span className="wl-ssids">{names.join(', ')}</span>}
                    </div>
                  )
                },
              },
            ]}
          />
        )}
      </div>
    </Drawer>
  )
}

/* ================= EasyMesh 사용 중: 메시 무선 이름·암호 ================= */

const MESH_AUTH_ALL = ['wpa3saewpa2psk_aes', 'wpa2psk_aes', 'open_none']
const MESH_AUTH_BAND = ['wpa3saewpa2psk_aes', 'wpa2psk_aes', 'open_none']
const MESH_AUTH_6G = ['wpa3sae_aes', 'owe_aes']

function meshAuthLabel(a: string, scope: 'all' | 'band' | '6g'): string {
  if (scope === 'all' && a === 'wpa2psk_aes') return authLabel('wpa2psk_aes_ex')
  if (scope === '6g' && a === 'owe_aes') return '암호 없음 (Enhanced Open)'
  return authLabel(a)
}

function meshWifiJson(w: MeshWifi, blankOwe: boolean): MeshWifi {
  const blank = w.authenc === 'open_none' || (blankOwe && w.authenc === 'owe_aes')
  return {
    type: w.type,
    enable: w.enable,
    hide: w.hide,
    access: w.access,
    authenc: w.authenc,
    ssid: w.ssid,
    password: blank ? '' : w.password,
  }
}

function meshCalls(d: MeshConfig, o: MeshConfig): RpcCall[] {
  const calls: RpcCall[] = []
  if (!deepEqual(d.wifi_all, o.wifi_all)) {
    calls.push({
      method: 'easymesh/config',
      params: { global: { enable: o.global.enable }, wifi_all: d.wifi_all.map((w) => meshWifiJson(w, false)) },
    })
  }
  d.wifi_band.forEach((b, i) => {
    const ob = o.wifi_band[i]
    if (!ob || deepEqual(b, ob)) return
    const onlyToggle = deepEqual({ ...b, enable: ob.enable }, ob)
    calls.push({
      method: 'easymesh/config',
      params: {
        wifi_band: [
          onlyToggle
            ? { band: b.band, enable: b.enable }
            : { band: b.band, enable: b.enable, separated: b.separated, bss: b.bss.map((w) => meshWifiJson(w, true)) },
        ],
      },
    })
  })
  return calls
}

function wifiErrors(w: MeshWifi | undefined): { ssid: string | null; password: string | null } {
  if (!w || (w.type === 'guest' && !w.enable)) return { ssid: null, password: null }
  return { ssid: ssidError(w.ssid), password: passwordError(w.password, w.authenc) }
}

function meshValidate(d: MeshConfig): string | null {
  const check = (w: MeshWifi | undefined, where: string) => {
    const e = wifiErrors(w)
    return e.ssid || e.password ? `${where}: ${e.ssid ?? e.password}` : null
  }
  for (const w of d.wifi_all) {
    const r = check(w, w.type === 'guest' ? '공통 게스트 무선' : '공통 무선')
    if (r) return r
  }
  for (const b of d.wifi_band) {
    if (!b.enable || !b.separated) continue
    for (const w of b.bss) {
      const r = check(w, `${bandName[b.band] ?? b.band} ${w.type === 'guest' ? '게스트 무선' : '무선'}`)
      if (r) return r
    }
  }
  return null
}

function meshConfirm(d: MeshConfig, o: MeshConfig): ReactNode | null {
  if (meshValidate(d) || deepEqual(d, o)) return null
  const lines: ReactNode[] = []
  const credsChanged = (a: MeshWifi | undefined, b: MeshWifi | undefined) =>
    !!a && !!b && (a.ssid !== b.ssid || a.password !== b.password || a.authenc !== b.authenc || a.hide !== b.hide || a.enable !== b.enable || a.access !== b.access)
  const changed: string[] = []
  d.wifi_all.forEach((w, i) => credsChanged(w, o.wifi_all[i]) && changed.push(w.type === 'guest' ? '공통 게스트 무선' : '공통 무선'))
  d.wifi_band.forEach((b, i) => {
    const ob = o.wifi_band[i]
    if (!ob) return
    if (b.separated !== ob.separated) changed.push(`${bandName[b.band]} 개별 설정`)
    b.bss.forEach((w, j) => credsChanged(w, ob.bss[j]) && changed.push(`${bandName[b.band]} ${w.type === 'guest' ? '게스트 무선' : '무선'}`))
  })
  if (changed.length) {
    lines.push(<>바뀌는 항목: <strong>{changed.join(', ')}</strong></>)
    lines.push('이 설정은 메시에 묶인 모든 공유기(에이전트 포함)에 함께 적용됩니다. 해당 무선에 연결돼 있던 기기는 모두 끊기고, 이름이나 암호가 바뀌었다면 새 이름·암호로 다시 연결해야 합니다.')
  }
  d.wifi_band.forEach((b, i) => {
    const ob = o.wifi_band[i]
    if (ob && ob.enable && !b.enable) {
      lines.push(`${bandName[b.band]} 무선을 끕니다. 그 대역으로만 붙는 기기는 연결이 끊깁니다.`)
      if (b.band === '5g') lines.push('5 GHz 무선을 끄면 무선 에이전트를 더 추가할 수 없습니다.')
    }
    if (ob && !ob.enable && b.enable) lines.push(`${bandName[b.band]} 무선을 켭니다.`)
  })
  lines.push(DISCONNECT_NOTE)
  return <ConfirmLines lines={lines} />
}

function MeshWifiSection() {
  const cfg = useCallsConfig<MeshConfig>('easymesh/config', {
    toCalls: meshCalls,
    validate: meshValidate,
    invalidate: ['easymesh/show/agent', 'wireless/band/info', 'system/info'],
    successMessage: '무선 설정을 메시 전체에 적용했습니다.',
  })
  const info = useRpc<{ info: { band: string; count: number }[] }>('easymesh/info')
  const counts = new Map((info.data?.info ?? []).map((x) => [x.band, x.count]))

  return (
    <Section
      title="무선 이름과 암호"
      description={
        <>
          EasyMesh 가 켜져 있어 무선 이름과 암호는 메시 전체에 같이 적용됩니다. 메시 동작 설정은 <Link to="/wireless/mesh">EasyMesh</Link>에서 바꿉니다.
        </>
      }
    >
      <ConfigForm cfg={cfg} confirm={meshConfirm}>
        {(d, c) => (
          <>
            <div className="wl-block">
              <div className="wl-block-head">
                <div>
                  공통 무선
                  <p className="wl-block-desc">‘개별 설정’을 끈 대역은 이 이름과 암호를 함께 씁니다.</p>
                </div>
                <MeshShareButtons list={cfg.original?.wifi_all} />
              </div>
              <div className="wl-block-body">
                {d.wifi_all.map((w, i) => (
                  <MeshWifiFields
                    key={w.type}
                    w={w}
                    scope="all"
                    onChange={(k, v) => c.set(['wifi_all', i, k], v)}
                    onAuth={(a) => c.set(['wifi_all', i], { ...w, authenc: a, password: isOpenAuth(a) ? '' : w.password })}
                    onGuest={(en, acc) => c.set(['wifi_all', i], { ...w, enable: en, access: acc ?? w.access })}
                  />
                ))}
              </div>
            </div>
            {d.wifi_band.map((b, bi) => (
              <MeshBandBlock
                key={b.band}
                b={b}
                count={counts.get(b.band)}
                commonSsid={d.wifi_all.find((w) => w.type === 'main')?.ssid ?? ''}
                saved={cfg.original?.wifi_band.find((x) => x.band === b.band)}
                set={(path, v) => c.set(['wifi_band', bi, ...path], v)}
              />
            ))}
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

/** 저장된 메시 무선 중 켜진 것마다 QR 공유 버튼을 둔다 */
function MeshShareButtons({ list }: { list: MeshWifi[] | undefined }) {
  const on = (list ?? []).filter((w) => (w.type === 'main' || w.enable) && w.ssid)
  if (!on.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--s-2)' }}>
      {on.map((w) => (
        <WifiShareButton
          key={w.type}
          label={w.type === 'guest' ? '게스트 QR로 공유' : 'QR로 공유'}
          network={{ ssid: w.ssid, password: w.password, authenc: w.authenc, hidden: w.hide }}
        />
      ))}
    </div>
  )
}

function MeshBandBlock({
  b,
  count,
  commonSsid,
  saved,
  set,
}: {
  b: MeshWifiBand
  count: number | undefined
  commonSsid: string
  saved: MeshWifiBand | undefined
  set: (path: (string | number)[], v: unknown) => void
}) {
  const scope = b.band.startsWith('6g') ? '6g' : 'band'
  return (
    <div className="wl-block">
      <div className="wl-block-head">
        <BandTitle band={b.band} extra={count === 0 ? <span className="wl-muted">(이 대역을 쓰는 공유기 없음)</span> : null} />
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--s-3)' }}>
          {saved?.enable && saved.separated && <MeshShareButtons list={saved.bss} />}
          <Switch checked={b.enable} onChange={(v) => set(['enable'], v)} label={b.enable ? '켜짐' : '꺼짐'} />
        </div>
      </div>
      <div className={`wl-block-body ${b.enable ? '' : 'wl-dim'}`}>
        <Field inline label="개별 설정" hint={b.separated ? '이 대역만의 이름과 암호를 씁니다.' : `공통 무선 이름 “${commonSsid}”을(를) 함께 씁니다.`}>
          <Segmented
            label={`${bandName[b.band]} 개별 설정`}
            value={b.separated ? 'on' : 'off'}
            onChange={(v) => set(['separated'], v === 'on')}
            options={[
              { value: 'on', label: '사용' },
              { value: 'off', label: '사용 안 함' },
            ]}
          />
        </Field>
        {b.separated &&
          b.bss.map((w, i) => (
            <MeshWifiFields
              key={w.type}
              w={w}
              scope={scope}
              disabled={!b.enable}
              onChange={(k, v) => set(['bss', i, k], v)}
              onAuth={(a) => set(['bss', i], { ...w, authenc: a, password: isOpenAuth(a) ? '' : w.password })}
              onGuest={(en, acc) => set(['bss', i], { ...w, enable: en, access: acc ?? w.access })}
            />
          ))}
      </div>
    </div>
  )
}

function MeshWifiFields({
  w,
  scope,
  disabled,
  onChange,
  onAuth,
  onGuest,
}: {
  w: MeshWifi
  scope: 'all' | 'band' | '6g'
  disabled?: boolean
  onChange: (k: keyof MeshWifi, v: unknown) => void
  onAuth: (a: string) => void
  onGuest: (enable: boolean, access?: 'all' | 'internet') => void
}) {
  const guest = w.type === 'guest'
  const base = scope === 'all' ? MESH_AUTH_ALL : scope === '6g' ? MESH_AUTH_6G : MESH_AUTH_BAND
  const options = base.includes(w.authenc) ? base : [...base, w.authenc]
  const err = wifiErrors(w)
  const prefix = guest ? '게스트 ' : ''
  return (
    <>
      {guest && (
        <Field inline label={<Term k="guestNetwork">게스트 무선</Term>} hint="손님용 무선입니다. ‘인터넷만 허용’이면 집 안 기기와 공유기 설정 화면에 닿지 못합니다.">
          <Select
            disabled={disabled}
            value={w.enable ? w.access : 'off'}
            onChange={(e) => {
              const v = e.target.value
              if (v === 'off') onGuest(false)
              else onGuest(true, v as 'all' | 'internet')
            }}
            options={[
              { value: 'off', label: '사용 안 함' },
              { value: 'all', label: '사용 · 모든 통신 허용' },
              { value: 'internet', label: '사용 · 인터넷만 허용' },
            ]}
          />
        </Field>
      )}
      {(!guest || w.enable) && (
        <>
          <Field inline label={guest ? '게스트 무선 이름' : <Term k="ssid">무선 이름</Term>} error={err.ssid}>
            <div className="form-stack" style={{ gap: 'var(--s-2)' }}>
              <TextInput value={w.ssid} disabled={disabled} onChange={(e) => onChange('ssid', e.target.value)} aria-label={`${prefix}무선 이름`} />
              <Checkbox checked={w.hide} disabled={disabled} onChange={(v) => onChange('hide', v)} label="이름 숨기기 (주변 기기 목록에 나타나지 않음)" />
            </div>
          </Field>
          <Field inline label={guest ? '게스트 보안 방식' : <Term k="authenc">보안 방식</Term>}>
            <Select
              disabled={disabled}
              value={w.authenc}
              onChange={(e) => onAuth(e.target.value)}
              options={options.map((a) => ({ value: a, label: meshAuthLabel(a, scope) }))}
              aria-label={`${prefix}보안 방식`}
            />
          </Field>
          {!isOpenAuth(w.authenc) && (
            <Field inline label={`${prefix}암호`} error={err.password} hint="8~63자, 또는 16진수 64자.">
              <PasswordInput value={w.password} disabled={disabled} onChange={(e) => onChange('password', e.target.value)} aria-label={`${prefix}암호`} />
            </Field>
          )}
          {isOpenAuth(w.authenc) && !guest && (
            <Field inline label={`${prefix}암호`}>
              <Notice tone="warn" title="암호 없이 누구나 접속할 수 있습니다." />
            </Field>
          )}
        </>
      )}
    </>
  )
}

/* ================= EasyMesh 미사용: 대역별 무선 네트워크(BSS) ================= */

function StandaloneNetworks() {
  const bssQ = useRpc<BssShow[]>('wireless/bss/show')
  const infoQ = useRpc<WirelessInfo[]>('wireless/info')
  const bandQ = useRpc<BandShow[]>('wireless/band/show')
  const [adding, setAdding] = useState<string | null>(null)

  if (bssQ.isLoading || infoQ.isLoading || bandQ.isLoading) return <Skeleton rows={6} />
  const err = bssQ.error ?? infoQ.error ?? bandQ.error
  if (err) return <ErrorNotice error={err} onRetry={() => (bssQ.refetch(), infoQ.refetch(), bandQ.refetch())} />

  const infos = [...(infoQ.data ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band))
  const all = bssQ.data ?? []

  return (
    <>
      {infos.map((inf) => {
        const list = all.filter((x) => x.bss.split('.')[0] === inf.band)
        const free = [1, 2, 3, 4].map((n) => `${inf.band}.${n}`).find((n) => !all.some((x) => x.bss === n))
        const bandShow = bandQ.data?.find((x) => x.band === inf.band)
        return (
          <Section
            key={inf.band}
            title={<BandTitle band={inf.band} extra={<span>무선 네트워크</span>} />}
            description="대역마다 무선 네트워크를 4개까지 둘 수 있습니다. 첫 번째가 기본 무선이고, 나머지는 손님용 등으로 씁니다."
            actions={
              <Button size="s" tone="primary" disabled={!free} onClick={() => setAdding(inf.band)} title={free ? undefined : '대역마다 최대 4개까지 추가할 수 있습니다.'}>
                <Icon name="plus" />
                무선 네트워크 추가
              </Button>
            }
          >
            {list.length === 0 ? (
              <Empty title="이 대역에 무선 네트워크가 없습니다.">‘무선 네트워크 추가’로 만들면 기기가 접속할 수 있습니다.</Empty>
            ) : (
              list.map((b) => <BssBlock key={b.bss} bss={b.bss} info={inf} channel={bandShow?.channel ?? '0'} />)
            )}
            {free && (
              <AddBssDrawer
                open={adding === inf.band}
                onClose={() => setAdding(null)}
                bss={free}
                info={inf}
                channel={bandShow?.channel ?? '0'}
              />
            )}
          </Section>
        )
      })}
    </>
  )
}

function bssJson(b: BssShow, channel: string) {
  return {
    commit: true,
    bss: b.bss,
    enable: b.enable,
    ssid: b.ssid,
    hide: b.hide,
    authenc: b.authenc,
    password: b.password ?? '',
    channel,
    radius: b.radius ?? null,
    access: b.access,
    maxsta: b.maxsta,
    band: b.band ?? [],
  }
}

function bssErrors(b: BssShow | undefined) {
  if (!b || !b.enable) return { ssid: null, password: null }
  return { ssid: ssidError(b.ssid), password: passwordError(b.password ?? '', b.authenc) }
}

function BssBlock({ bss, info, channel }: { bss: string; info: WirelessInfo; channel: string }) {
  const qc = useQueryClient()
  const cfg = useCallsConfig<BssShow[]>('wireless/bss/show', {
    toCalls: (d, o) => {
      const n = d.find((x) => x.bss === bss)
      const p = o.find((x) => x.bss === bss)
      if (!n || !p || deepEqual(n, p)) return []
      if (!n.enable && p.enable) return [{ method: 'wireless/bss/set', params: { bss, enable: false, commit: true } }]
      return [{ method: 'wireless/bss/set', params: bssJson(n, channel) }]
    },
    validate: (d) => {
      const e = bssErrors(d.find((x) => x.bss === bss))
      return e.ssid ?? e.password
    },
    invalidate: ['wireless/bss/info', 'wireless/band/info'],
  })
  const isMain = bss.endsWith('.1')
  const saved = cfg.original?.find((x) => x.bss === bss)

  return (
    <div className="wl-block">
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) => {
          const n = d.find((x) => x.bss === bss)
          const p = o.find((x) => x.bss === bss)
          if (!n || !p || deepEqual(n, p)) return null
          const e = bssErrors(n)
          if (e.ssid || e.password) return null
          const lines: ReactNode[] = []
          if (!n.enable && p.enable) lines.push(`“${p.ssid}” 무선을 끕니다. 이 무선에 연결된 기기는 모두 끊깁니다.`)
          else lines.push(`“${p.ssid}” 무선 설정을 바꿉니다. 이 무선에 연결된 기기는 모두 끊기고, 이름이나 암호가 바뀌었다면 새 이름·암호로 다시 연결해야 합니다.`)
          if (n.access === 'internet' && p.access !== 'internet')
            lines.push('‘인터넷만 허용’으로 바꾸면 이 무선으로는 공유기 설정 화면에 접속할 수 없습니다.')
          lines.push(DISCONNECT_NOTE)
          return <ConfirmLines lines={lines} />
        }}
      >
        {(d, c) => {
          const i = d.findIndex((x) => x.bss === bss)
          const b = d[i]
          if (!b) return <Empty title="이 무선 네트워크가 사라졌습니다.">목록을 새로 불러오세요.</Empty>
          const set = (k: keyof BssShow, v: unknown) => c.set([i, k], v)
          const err = bssErrors(b)
          const options = [...info.authenc_personal, ...(info.authenc_personal.includes(b.authenc) ? [] : [b.authenc])]
          return (
            <>
              <div className="wl-block-head">
                <span>
                  {isMain ? '기본 무선' : `추가 무선 ${bss.split('.')[1]}`} <span className="wl-muted mono">{bss}</span>
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--s-3)' }}>
                  {saved?.enable && saved.ssid && (
                    <WifiShareButton network={{ ssid: saved.ssid, password: saved.password, authenc: saved.authenc, hidden: saved.hide }} />
                  )}
                  <Switch checked={b.enable} onChange={(v) => set('enable', v)} label={b.enable ? '켜짐' : '꺼짐'} />
                </div>
              </div>
              <div className={b.enable ? '' : 'wl-dim'}>
                <Field inline label={<Term k="ssid">무선 이름</Term>} error={err.ssid}>
                  <div className="form-stack" style={{ gap: 'var(--s-2)' }}>
                    <TextInput value={b.ssid} disabled={!b.enable} onChange={(e) => set('ssid', e.target.value)} aria-label="무선 이름" />
                    <Checkbox checked={b.hide} disabled={!b.enable} onChange={(v) => set('hide', v)} label="이름 숨기기 (주변 기기 목록에 나타나지 않음)" />
                  </div>
                </Field>
                <Field inline label={<Term k="authenc">보안 방식</Term>}>
                  <Select
                    disabled={!b.enable}
                    value={b.authenc}
                    onChange={(e) => set('authenc', e.target.value)}
                    options={options.map((a) => ({ value: a, label: `${authLabel(a)}${a === info.recommend_authenc ? ' (권장)' : ''}` }))}
                    aria-label="보안 방식"
                  />
                </Field>
                {!isOpenAuth(b.authenc) ? (
                  <Field inline label="암호" error={err.password} hint="8~63자, 또는 16진수 64자.">
                    <PasswordInput value={b.password ?? ''} disabled={!b.enable} onChange={(e) => set('password', e.target.value)} aria-label="암호" />
                  </Field>
                ) : (
                  <Field inline label="암호">
                    <Notice tone="warn" title="암호 없이 누구나 접속할 수 있습니다." />
                  </Field>
                )}
                <Field inline label="통신 정책" hint={b.access === 'internet' ? '이 무선에 연결된 기기는 인터넷만 쓰고, 집 안 기기와 공유기 설정 화면에는 닿지 못합니다.' : undefined}>
                  <Segmented
                    label="통신 정책"
                    value={b.access}
                    onChange={(v) => set('access', v)}
                    options={[
                      { value: 'all', label: '모든 통신 허용' },
                      { value: 'internet', label: '인터넷만 허용' },
                    ]}
                  />
                </Field>
                <Field inline label="최대 접속 기기" hint="0 이면 제한하지 않습니다.">
                  <TextInput
                    type="number"
                    min={0}
                    max={255}
                    disabled={!b.enable}
                    value={String(b.maxsta)}
                    onChange={(e) => set('maxsta', Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                    suffix="대"
                    aria-label="최대 접속 기기"
                  />
                </Field>
              </div>
            </>
          )
        }}
      </ConfigForm>
      {!isMain && saved && (
        <div className="wl-actions">
          <ActionButton
            label="이 무선 네트워크 삭제"
            tone="danger"
            method="wireless/bss/clear"
            params={bss}
            confirmTitle={`“${saved.ssid}” 무선 네트워크를 삭제할까요?`}
            confirmBody={<ConfirmLines lines={['이 무선에 연결된 기기는 모두 끊깁니다.', DISCONNECT_NOTE]} />}
            done="무선 네트워크를 삭제했습니다."
            onDone={() => {
              qc.invalidateQueries({ queryKey: ['rpc', 'wireless/bss/show'] })
              qc.invalidateQueries({ queryKey: ['rpc', 'wireless/bss/info'] })
            }}
          />
        </div>
      )}
    </div>
  )
}

function AddBssDrawer({
  open,
  onClose,
  bss,
  info,
  channel,
}: {
  open: boolean
  onClose: () => void
  bss: string
  info: WirelessInfo
  channel: string
}) {
  const qc = useQueryClient()
  const blank = (): BssShow => ({
    bss,
    enable: true,
    ssid: '',
    hide: false,
    authenc: info.recommend_authenc || info.authenc_personal[0] || 'open_none',
    password: '',
    access: 'internet',
    maxsta: 0,
    band: [],
    radius: null,
  })
  const [d, setD] = useState<BssShow>(blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const err = bssErrors(d)

  const submit = async () => {
    const e = err.ssid ?? err.password
    if (e) {
      setError(e)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await rpc('wireless/bss/set', bssJson(d, channel))
      toast('무선 네트워크를 추가했습니다.')
      qc.invalidateQueries({ queryKey: ['rpc', 'wireless/bss/show'] })
      qc.invalidateQueries({ queryKey: ['rpc', 'wireless/bss/info'] })
      setD(blank())
      onClose()
    } catch (x) {
      setError(describeError(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${bandName[info.band] ?? info.band} 무선 네트워크 추가`}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button tone="primary" busy={busy} onClick={submit}>
            추가
          </Button>
        </>
      }
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {error && <Notice tone="bad" title={error} />}
        <p className="wl-muted">
          새 무선 네트워크는 <span className="mono">{bss}</span> 자리에 만들어집니다. 추가하는 동안 이 대역의 무선이 잠시 다시 시작되어 연결돼 있던 기기가 몇 초 끊길 수 있습니다.
        </p>
        <Field label="무선 이름" error={d.ssid ? err.ssid : null}>
          <TextInput value={d.ssid} onChange={(e) => setD({ ...d, ssid: e.target.value })} autoFocus />
        </Field>
        <Field label="보안 방식">
          <Select
            value={d.authenc}
            onChange={(e) => setD({ ...d, authenc: e.target.value })}
            options={info.authenc_personal.map((a) => ({ value: a, label: `${authLabel(a)}${a === info.recommend_authenc ? ' (권장)' : ''}` }))}
          />
        </Field>
        {!isOpenAuth(d.authenc) && (
          <Field label="암호" error={d.password ? err.password : null} hint="8~63자, 또는 16진수 64자.">
            <PasswordInput value={d.password ?? ''} onChange={(e) => setD({ ...d, password: e.target.value })} />
          </Field>
        )}
        <Field label="통신 정책" hint="손님용이라면 ‘인터넷만 허용’을 고르세요. 집 안 기기와 공유기 설정 화면에 닿지 못합니다.">
          <Segmented
            label="통신 정책"
            value={d.access}
            onChange={(v) => setD({ ...d, access: v })}
            options={[
              { value: 'internet', label: '인터넷만 허용' },
              { value: 'all', label: '모든 통신 허용' },
            ]}
          />
        </Field>
        <Checkbox checked={d.hide} onChange={(v) => setD({ ...d, hide: v })} label="이름 숨기기" />
        <button type="submit" hidden />
      </form>
    </Drawer>
  )
}

/* ================= 무선 세부 설정(채널·대역폭·모드·출력) ================= */

function bandJson(b: BandShow) {
  return {
    commit: true,
    band: b.band,
    channel: b.channel,
    mode: b.mode,
    width: b.width,
    country: b.country,
    beacon_interval: b.beacon_interval,
    power: b.power,
    wps: b.wps,
    vht_for_2g: b.vht_for_2g ?? false,
    wmm: b.wmm,
    num_of_streams: b.num_of_streams ?? b.num_of_stream ?? 1,
    distance: b.distance,
    mu_mimo_mode: b.mu_mimo_mode,
    stbc: b.stbc,
    ldpc: b.ldpc,
  }
}

const countryLabel: Record<string, string> = { KR: '대한민국', US: '미국', EU: '유럽' }

function bandValidate(d: BandShow[]): string | null {
  for (const b of d) {
    if (!(b.power >= 1 && b.power <= 100)) return `${bandName[b.band]} 출력은 1~100% 사이여야 합니다.`
    if (!(b.beacon_interval >= 20 && b.beacon_interval <= 1000)) return `${bandName[b.band]} Beacon 주기는 20~1000 사이여야 합니다.`
  }
  return null
}

function BandSettings({ editable }: { editable: boolean }) {
  const cfg = useCallsConfig<BandShow[]>('wireless/band/show', {
    toCalls: (d, o) =>
      d.filter((b, i) => !deepEqual(b, o[i])).map((b) => ({ method: 'wireless/band/set', params: bandJson(b) })),
    validate: bandValidate,
    invalidate: ['wireless/band/info', 'wireless/channel/list'],
    successMessage: '무선 세부 설정을 저장했습니다.',
  })
  const infoQ = useRpc<WirelessInfo[]>('wireless/info')

  if (!editable) return <BandSettingsReadOnly />

  return (
    <Section title="무선 세부 설정" description="채널, 채널 크기, 무선 모드, 출력 세기입니다. 바꾸면 그 대역의 무선이 다시 시작되어 연결된 기기가 몇 초 끊깁니다.">
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) => {
          if (bandValidate(d) || deepEqual(d, o)) return null
          const lines: ReactNode[] = []
          d.forEach((b, i) => {
            const p = o[i]
            if (!p || deepEqual(b, p)) return
            lines.push(`${bandName[b.band]} 무선이 다시 시작되어 이 대역에 연결된 기기가 몇 초 끊깁니다.`)
            const ch = primaryChannel(b.channel) ?? 0
            if (b.band.startsWith('5g') && b.channel !== p.channel && ch >= 52 && ch < 149)
              lines.push('52~144 채널은 DFS 채널입니다. 쓰기 전에 60초 동안 레이더를 확인하고, 레이더가 잡히면 채널이 자동으로 바뀔 수 있습니다.')
            if (b.band.startsWith('5g') && b.width === 160 && p.width !== 160)
              lines.push('채널 크기 160 MHz 는 DFS 채널을 포함하므로, 고른 채널 번호가 자동으로 바뀔 수 있습니다.')
            if (b.band.startsWith('5g') && b.channel !== p.channel && (ch === 48 || (ch === 44 && (b.width === 40 || b.width === 80))))
              lines.push('이 채널은 전파법상 저출력 채널입니다. 멀리서 접속하는 기기가 있다면 다른 채널을 권합니다.')
          })
          lines.push(DISCONNECT_NOTE)
          return <ConfirmLines lines={lines} />
        }}
      >
        {(d, c) => (
          <>
            {d.map((b, i) => (
              <BandFields
                key={b.band}
                b={b}
                info={infoQ.data?.find((x) => x.band === b.band)}
                set={(k, v) => c.set([i, k], v)}
                setBand={(n) => c.set([i], n)}
              />
            ))}
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

function BandFields({
  b,
  info,
  set,
  setBand,
}: {
  b: BandShow
  info: WirelessInfo | undefined
  set: (k: keyof BandShow, v: unknown) => void
  setBand: (n: BandShow) => void
}) {
  const chQ = useRpc<string[]>('wireless/channel/list', b.band)
  const list = chQ.data ?? []
  const channels = list.length ? ['0.0', ...list.filter((x) => x !== '0.0')] : ['0.0']
  if (!channels.includes(b.channel)) channels.push(b.channel)
  const widths = info?.width?.length ? info.width : [b.width]
  const modes = info?.mode?.length ? info.mode : [b.mode]

  return (
    <div className="wl-block">
      <div className="wl-block-head">
        <BandTitle band={b.band} />
      </div>
      <div className="wl-block-body">
        <Field inline label={<Term k="channel">채널</Term>} hint={chQ.isError ? `채널 목록을 불러오지 못했습니다: ${describeError(chQ.error)}` : '자동이면 공유기가 한산한 채널을 고릅니다.'}>
          <Select
            value={b.channel}
            onChange={(e) => set('channel', e.target.value)}
            options={channels.map((c) => ({ value: c, label: channelLabel(b.band, c) }))}
            aria-label={`${bandName[b.band]} 채널`}
          />
        </Field>
        <Field inline label={<Term k="channelWidth">채널 크기</Term>} hint="채널 크기를 바꾸면 채널은 ‘자동’으로 돌아갑니다. 저장한 뒤 원하는 채널을 다시 고르세요.">
          <Segmented
            label={`${bandName[b.band]} 채널 크기`}
            value={b.width}
            onChange={(v) => setBand({ ...b, width: v, channel: v === b.width ? b.channel : '0.0' })}
            options={[...widths].sort((x, y) => x - y).map((w) => ({ value: w, label: `${w} MHz` }))}
          />
        </Field>
        <Field inline label="무선 모드">
          <Select
            value={b.mode}
            onChange={(e) => set('mode', e.target.value)}
            options={modes.map((m) => ({ value: m, label: m === '11ax' ? '802.11ax (Wi-Fi 6)' : m === '11be' ? '802.11be (Wi-Fi 7)' : m === '11ac' ? '802.11ac (Wi-Fi 5)' : `802.${m}` }))}
            aria-label={`${bandName[b.band]} 무선 모드`}
          />
        </Field>
        <Field inline label={<Term k="txPower">출력 세기</Term>} hint="낮추면 전파가 닿는 거리가 줄어듭니다.">
          <div className="wl-range">
            <input
              type="range"
              min={1}
              max={100}
              value={b.power}
              onChange={(e) => set('power', Number(e.target.value))}
              aria-label={`${bandName[b.band]} 출력 세기`}
            />
            <output className="num">{b.power}%</output>
          </div>
        </Field>
        <Field inline label={<Term k="beacon">Beacon 주기</Term>} hint="20~1000. 보통은 기본값 100 을 그대로 둡니다.">
          <TextInput
            type="number"
            min={20}
            max={1000}
            value={String(b.beacon_interval)}
            onChange={(e) => set('beacon_interval', Math.trunc(Number(e.target.value) || 0))}
            aria-label={`${bandName[b.band]} Beacon 주기`}
          />
        </Field>
        <Field inline label="지역">
          <span>{countryLabel[b.country] ?? b.country}</span>
        </Field>
      </div>
    </div>
  )
}

function BandSettingsReadOnly() {
  const q = useRpc<BandShow[]>('wireless/band/show')
  return (
    <Section
      flush
      title="무선 세부 설정"
      description="EasyMesh 를 쓰는 동안에는 공유기가 채널·채널 크기·출력 설정을 막아 둡니다. 지금 값만 보여 줍니다."
    >
      {q.isLoading ? (
        <Skeleton rows={4} />
      ) : q.isError ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="wl-grid">
          {[...(q.data ?? [])]
            .sort((a, b) => bandOrder(a.band) - bandOrder(b.band))
            .map((b) => (
              <div key={b.band} className="wl-cell">
                <div className="wl-cell-head">
                  <BandTitle band={b.band} />
                </div>
                <KeyValue
                  items={[
                    { k: '채널', v: channelLabel(b.band, b.channel) },
                    { k: '채널 크기', v: <span className="num">{b.width} MHz</span> },
                    { k: '무선 모드', v: b.mode },
                    { k: '출력 세기', v: <span className="num">{b.power}%</span> },
                    { k: '지역', v: countryLabel[b.country] ?? b.country },
                  ]}
                />
              </div>
            ))}
        </div>
      )}
    </Section>
  )
}
