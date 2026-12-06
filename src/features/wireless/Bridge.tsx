import { useState, type ReactNode } from 'react'
import { describeError, rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, DataTable, Page } from '../../components/patterns'
import {
  Button,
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
  TextInput,
} from '../../components/ui'
import { Icon } from '../../components/icons'
import { Term } from '../../components/Term'
import { deepEqual } from '../../lib/obj'
import { rssiLabel, rssiTone } from '../../lib/format'
import {
  BandTitle,
  ConfirmLines,
  MeshLockNotice,
  PasswordInput,
  authLabel,
  bandName,
  bandOrder,
  isOpenAuth,
  passwordError,
  primaryChannel,
  ssidError,
  useCallsConfig,
  useMeshActive,
  type BandInfo,
  type WirelessInfo,
} from './shared'
import './wireless.css'

interface ClientShow {
  band: string
  enable: boolean
  type: 'bridge' | 'wan'
  bssid: string
  ssid: string
  authenc: string
  password: string
  bands?: string[]
}

interface ClientInfo {
  band: string
  mac: string
  connection: boolean
  ap_mac: string
  channel: string
  rssi: number
  normal_power: number
}

interface ScanAp {
  bssid: string
  ssid: string
  band: string
  channel: string
  bandwidth: number
  rssi: number
  normal_power: number
  authenc: string
  wps_pbc?: boolean
}

function clientJson(c: ClientShow) {
  return {
    commit: true,
    band: c.band,
    enable: c.enable,
    type: c.type,
    bssid: c.bssid,
    ssid: c.ssid,
    authenc: c.authenc,
    password: isOpenAuth(c.authenc) ? '' : c.password,
  }
}

function clientValidate(d: ClientShow[]): string | null {
  const wans = d.filter((c) => c.enable && c.type === 'wan')
  if (wans.length > 1) return '무선 WAN 은 한 대역에서만 쓸 수 있습니다. 다른 대역의 무선 WAN 을 먼저 끄세요.'
  for (const c of d) {
    if (!c.enable) continue
    const e = ssidError(c.ssid) ?? passwordError(c.password, c.authenc)
    if (e) return `${bandName[c.band] ?? c.band}: ${e}`
  }
  return null
}

export default function Bridge() {
  const mesh = useMeshActive()
  const infoQ = useRpc<ClientInfo[]>('wireless/client/info', undefined, { refetchInterval: 10_000 })
  const wlQ = useRpc<WirelessInfo[]>('wireless/info')
  const bandQ = useRpc<BandInfo[]>('wireless/band/info')
  const [scanBand, setScanBand] = useState<string | null>(null)
  const [picked, setPicked] = useState<{ band: string; ap: ScanAp } | null>(null)

  const cfg = useCallsConfig<ClientShow[]>('wireless/client/show', {
    toCalls: (d, o) => d.filter((c, i) => !deepEqual(c, o[i])).map((c) => ({ method: 'wireless/client/set', params: clientJson(c) })),
    validate: clientValidate,
    invalidate: ['wireless/client/info', 'wireless/band/info'],
  })

  const confirm = (d: ClientShow[], o: ClientShow[]): ReactNode | null => {
    if (clientValidate(d) || deepEqual(d, o)) return null
    const lines: ReactNode[] = []
    d.forEach((c, i) => {
      const p = o[i]
      if (!p || deepEqual(c, p)) return
      const name = bandName[c.band] ?? c.band
      if (!c.enable && p.enable) lines.push(`${name} 멀티 브리지를 끕니다. 위쪽 공유기와의 무선 연결이 끊깁니다.`)
      else if (c.enable) {
        lines.push(`${name} 무선으로 “${c.ssid}” 에 연결합니다. 연결하는 동안 이 대역의 무선이 다시 시작되어 연결된 기기가 잠시 끊깁니다.`)
        if (c.type === 'wan')
          lines.push(<strong>무선 WAN 을 쓰면 유선 WAN(지금 인터넷 회선)을 쓸 수 없습니다. 인터넷과 이 콘솔 접속이 끊길 수 있습니다.</strong>)
      }
    })
    return <ConfirmLines lines={lines} />
  }

  return (
    <Page
      title="멀티 브리지"
      description="이 공유기를 다른 공유기의 WiFi 에 무선으로 붙여, 무선 신호를 넓히거나(브리지) 그 WiFi 로 인터넷을 받습니다(무선 WAN)."
    >
      {mesh.active && <MeshLockNotice what="멀티 브리지" />}
      <Section flush title="연결 상태" description="10초마다 새로 읽습니다.">
        {infoQ.isLoading ? (
          <Skeleton rows={3} />
        ) : infoQ.isError ? (
          <ErrorNotice error={infoQ.error} onRetry={() => infoQ.refetch()} />
        ) : !(infoQ.data ?? []).length ? (
          <Empty title="멀티 브리지 정보가 없습니다.">공유기가 이 기능의 상태를 알려 주지 않았습니다.</Empty>
        ) : (
          <div className="wl-grid">
            {[...(infoQ.data ?? [])]
              .sort((a, b) => bandOrder(a.band) - bandOrder(b.band))
              .map((s) => (
                <div key={s.band} className="wl-cell">
                  <div className="wl-cell-head">
                    <BandTitle band={s.band} />
                    <Status tone={s.connection ? 'ok' : 'idle'}>{s.connection ? '연결됨' : '연결 안 됨'}</Status>
                  </div>
                  {s.connection ? (
                    <KeyValue
                      items={[
                        { k: '위쪽 공유기', v: <span className="mono">{s.ap_mac || '—'}</span> },
                        { k: '채널', v: primaryChannel(s.channel) ?? (s.channel || '—') },
                        {
                          k: <Term k="rssi">신호</Term>,
                          v: (
                            <span className="wl-inline">
                              <span className="num">
                                {s.rssi} dBm · {s.normal_power}%
                              </span>
                              <Status tone={rssiTone(s.rssi)}>{rssiLabel(s.rssi)}</Status>
                            </span>
                          ),
                        },
                      ]}
                    />
                  ) : (
                    <p className="wl-muted">이 대역으로 다른 공유기에 연결돼 있지 않습니다.</p>
                  )}
                </div>
              ))}
          </div>
        )}
      </Section>

      <Section title={<Term k="multiBridge">멀티 브리지 설정</Term>}>
        {mesh.active ? (
          <ConfigReadOnly />
        ) : (
          <ConfigForm cfg={cfg} confirm={confirm}>
            {(d, c) => (
              <>
                {d.map((cl, i) => {
                  const inf = wlQ.data?.find((x) => x.band === cl.band)
                  const options = inf?.authenc_personal?.length ? inf.authenc_personal : [cl.authenc]
                  const authOpts = options.includes(cl.authenc) ? options : [...options, cl.authenc]
                  const set = (k: keyof ClientShow, v: unknown) => c.set([i, k], v)
                  const dfs = bandQ.data?.find((b) => b.band === cl.band)?.dfs_status
                  const scanBlocked = dfs === 'silence' || dfs === 'switching'
                  const ssidErr = cl.enable && cl.ssid ? ssidError(cl.ssid) : null
                  const pwErr = cl.enable && cl.password ? passwordError(cl.password, cl.authenc) : null
                  return (
                    <div key={cl.band} className="wl-block">
                      <div className="wl-block-head">
                        <BandTitle band={cl.band} />
                        <Switch checked={cl.enable} onChange={(v) => set('enable', v)} label={cl.enable ? '사용' : '사용 안 함'} />
                      </div>
                      <div className={`wl-block-body ${cl.enable ? '' : 'wl-dim'}`}>
                        <Field
                          inline
                          label="방식"
                          hint={cl.type === 'wan' ? '연결한 WiFi 로 인터넷을 받습니다. 그동안 유선 WAN 은 쓸 수 없습니다.' : '연결한 WiFi 의 신호를 이 공유기가 이어서 넓힙니다.'}
                        >
                          <Segmented
                            label={`${bandName[cl.band]} 방식`}
                            value={cl.type}
                            onChange={(v) => set('type', v)}
                            options={[
                              { value: 'bridge', label: '브리지' },
                              { value: 'wan', label: '무선 WAN' },
                            ]}
                          />
                        </Field>
                        <Field inline label={<Term k="ssid">연결할 WiFi</Term>} error={ssidErr}>
                          <div className="wl-inline">
                            <TextInput value={cl.ssid} disabled={!cl.enable} onChange={(e) => set('ssid', e.target.value)} aria-label="연결할 WiFi 이름" />
                            <Button
                              size="s"
                              type="button"
                              disabled={!cl.enable || scanBlocked}
                              title={scanBlocked ? 'DFS 상태에서는 주변 AP 를 검색할 수 없습니다.' : undefined}
                              onClick={() => setScanBand(cl.band)}
                            >
                              <Icon name="search" />
                              주변 WiFi 검색
                            </Button>
                          </div>
                          {picked?.band === cl.band && picked.ap.bssid && (
                            <p className="field-hint">
                              고른 AP: <span className="mono">{picked.ap.bssid}</span> · 채널 {primaryChannel(picked.ap.channel) ?? picked.ap.channel}
                            </p>
                          )}
                        </Field>
                        <Field inline label={<Term k="authenc">보안 방식</Term>}>
                          <Select
                            disabled={!cl.enable}
                            value={cl.authenc}
                            onChange={(e) => set('authenc', e.target.value)}
                            options={authOpts.map((a) => ({ value: a, label: authLabel(a) }))}
                            aria-label="보안 방식"
                          />
                        </Field>
                        {!isOpenAuth(cl.authenc) && (
                          <Field inline label="암호" error={pwErr} hint="연결할 WiFi 의 암호입니다.">
                            <PasswordInput value={cl.password} disabled={!cl.enable} onChange={(e) => set('password', e.target.value)} aria-label="암호" />
                          </Field>
                        )}
                      </div>
                    </div>
                  )
                })}
              </>
            )}
          </ConfigForm>
        )}
        <ScanApDrawer
          band={scanBand}
          supported={wlQ.data?.find((x) => x.band === scanBand)?.authenc_personal ?? []}
          onClose={() => setScanBand(null)}
          onPick={(ap) => {
            const d = cfg.draft ?? []
            const i = d.findIndex((x) => x.band === scanBand)
            if (i < 0) return
            cfg.set([i], { ...d[i], ssid: ap.ssid, authenc: ap.authenc })
            setPicked({ band: d[i].band, ap })
            setScanBand(null)
          }}
        />
      </Section>
    </Page>
  )
}

function ConfigReadOnly() {
  const q = useRpc<ClientShow[]>('wireless/client/show')
  if (q.isLoading) return <Skeleton rows={3} />
  if (q.isError) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
  return (
    <div className="wl-grid">
      {(q.data ?? []).map((c) => (
        <div key={c.band} className="wl-cell">
          <div className="wl-cell-head">
            <BandTitle band={c.band} />
            <Status tone={c.enable ? 'ok' : 'idle'}>{c.enable ? '사용' : '사용 안 함'}</Status>
          </div>
          {c.enable && (
            <KeyValue
              items={[
                { k: '방식', v: c.type === 'wan' ? '무선 WAN' : '브리지' },
                { k: '연결할 WiFi', v: c.ssid || '—' },
              ]}
            />
          )}
        </div>
      ))}
    </div>
  )
}

function ScanApDrawer({
  band,
  supported,
  onClose,
  onPick,
}: {
  band: string | null
  supported: string[]
  onClose: () => void
  onPick: (ap: ScanAp) => void
}) {
  const [rows, setRows] = useState<ScanAp[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (b: string) => {
    setBusy(true)
    setError(null)
    setRows(null)
    try {
      const r = (await rpc<ScanAp[] | null>('wireless/scan', b)) ?? []
      const seen = new Set<string>()
      const list = r
        .filter((x) => x.ssid)
        .sort((a, b) => b.normal_power - a.normal_power || a.ssid.localeCompare(b.ssid))
        .filter((x) => {
          const k = `${x.ssid}|${x.authenc}`
          if (seen.has(k)) return false
          seen.add(k)
          return true
        })
      setRows(list)
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={band !== null}
      onClose={() => {
        setRows(null)
        setError(null)
        onClose()
      }}
      title={band ? `${bandName[band] ?? band} 주변 WiFi` : ''}
      footer={
        band && (
          <Button tone="primary" busy={busy} onClick={() => run(band)}>
            {rows ? '다시 검색' : '검색 시작'}
          </Button>
        )
      }
    >
      <div className="form-stack">
        <p className="wl-muted">주변 WiFi 를 검색합니다. 몇 초 걸리며, 고르면 이름과 보안 방식이 채워집니다. 암호는 직접 입력하세요.</p>
        {busy && <Skeleton rows={6} />}
        {error && <Notice tone="bad" title={error} />}
        {rows && !rows.length && <Empty title="검색 결과가 없습니다.">잠시 뒤 다시 검색해 보세요.</Empty>}
        {rows && rows.length > 0 && (
          <DataTable
            dense
            rows={rows}
            rowKey={(r) => `${r.bssid}|${r.ssid}`}
            onRowClick={(r) => {
              if (!supported.includes(r.authenc)) {
                setError(`“${r.ssid}” 은(는) 이 공유기가 연결할 수 없는 보안 방식(${authLabel(r.authenc)})을 씁니다.`)
                return
              }
              onPick(r)
            }}
            columns={[
              { key: 'ssid', header: '이름', render: (r) => <strong>{r.ssid}</strong> },
              { key: 'ch', header: '채널', render: (r) => <span className="num">{primaryChannel(r.channel) ?? r.channel}</span>, width: '64px' },
              {
                key: 'sig',
                header: '신호',
                render: (r) => (
                  <span className="wl-inline">
                    <span className="num">{r.normal_power}%</span>
                    <Status tone={rssiTone(r.rssi)}>{rssiLabel(r.rssi)}</Status>
                  </span>
                ),
              },
              { key: 'auth', header: '보안', render: (r) => <span className="wl-ssids">{authLabel(r.authenc)}</span> },
            ]}
          />
        )}
      </div>
    </Drawer>
  )
}
