import { useMemo, useState } from 'react'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import type { Station } from '../../api/types'
import { ConfigForm, CrudList, Page, useConfig, type Column } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Button, Checkbox, Empty, Field, Notice, Section, Segmented, Select, Status, Switch, Tag, TextInput, type StatusTone } from '../../components/ui'
import { formatBytes, formatDuration, isValidIPv4, isValidMac } from '../../lib/format'
import { toast } from '../../components/toast'
import { SecretInput, toInt, useInvalidate } from './shared'
import './vpn.css'

type Proto = 'pptp' | 'l2tp' | 'openvpn' | 'wireguard'

interface VpnServer {
  id: number
  proto: Proto
  desc: string
  server: string
  user?: string
  passwd?: string
  secret?: string
  keep?: boolean
  defgw?: boolean
  mtu?: number
  mru?: number
}

interface VpnStatus {
  vpn_id: number
  status?: 'connecting' | 'connected' | 'disconnected' | 'fail' | string
  timestamp?: number
  hisaddr?: string
  traffic?: { tx_bytes?: number; rx_bytes?: number }
}

interface VpnFilter {
  id: number
  vpn_id: number
  desc: string
  src: string
  src_excpt: boolean
  target: string
  target_excpt: boolean
  nlock: boolean
}

const OPENVPN_DIR = '/etc/econf/vpnclient/openvpn/'

const protoLabel: Record<string, string> = { pptp: 'PPTP', l2tp: 'L2TP', openvpn: 'OpenVPN', wireguard: 'WireGuard' }

const statusMeta: Record<string, { tone: StatusTone; label: string }> = {
  connecting: { tone: 'warn', label: '연결 중' },
  connected: { tone: 'ok', label: '연결됨' },
  disconnected: { tone: 'idle', label: '연결 안 됨' },
  fail: { tone: 'bad', label: '연결 실패' },
}

export default function Client() {
  const servers = useRpc<VpnServer[]>('vpncli/server/list')
  const status = useRpc<VpnStatus[]>('vpncli/status/list', undefined, { refetchInterval: 5_000 })
  const statusById = useMemo(() => new Map((status.data ?? []).map((s) => [s.vpn_id, s])), [status.data])
  return (
    <Page
      title="VPN 클라이언트"
      description="공유기가 외부 VPN 서버(회사·VPN 업체)에 연결하고, 고른 기기의 트래픽만 그 VPN 으로 보냅니다."
    >
      <ServerSection servers={servers} statusById={statusById} />
      <FilterSection servers={servers.data ?? []} />
      <MudfishSection />
    </Page>
  )
}

/* ---------- VPN 서버 ---------- */

interface ServerDraft {
  proto: Exclude<Proto, 'wireguard'>
  desc: string
  server: string
  user: string
  passwd: string
  secret: string
  keep: boolean
  defgw: boolean
  mtu: string
  mru: string
  file: File | null
}

function fileName(server: string): string {
  return server.slice(server.lastIndexOf('/') + 1)
}

async function fileToBase64(f: File): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

async function saveServer(d: ServerDraft, id?: number) {
  const p: Record<string, unknown> = {}
  if (id != null) p.id = id
  if (d.proto === 'openvpn') {
    let name = fileName(d.server)
    if (d.file) {
      name = d.file.name
      await rpc('vpncli/upload/config', { filename: name, data: await fileToBase64(d.file) })
    }
    Object.assign(p, {
      server: OPENVPN_DIR + name,
      proto: 'openvpn',
      desc: d.desc.trim(),
      user: d.user,
      passwd: d.passwd,
      keep: d.keep,
      defgw: d.defgw,
    })
  } else {
    Object.assign(p, {
      server: d.server.trim(),
      proto: d.proto,
      desc: d.desc.trim(),
      user: d.user,
      passwd: d.passwd,
      keep: d.keep,
      defgw: d.defgw,
      mtu: toInt(d.mtu, 0),
      mru: toInt(d.mru, 0),
    })
    if (d.proto === 'l2tp') p.secret = d.secret
  }
  return rpc('vpncli/server/set', p)
}

function ServerSection({
  servers,
  statusById,
}: {
  servers: ReturnType<typeof useRpc<VpnServer[]>>
  statusById: Map<number, VpnStatus>
}) {
  const invalidate = useInvalidate()
  const [busy, setBusy] = useState<number | null>(null)
  const rows = (servers.data ?? []).filter((s) => s.proto !== 'wireguard')
  const wgCount = (servers.data ?? []).length - rows.length

  const connect = async (s: VpnServer, on: boolean) => {
    setBusy(s.id)
    try {
      await rpc(on ? 'vpncli/connect' : 'vpncli/disconnect', s.id)
      await invalidate('vpncli/status/list')
      toast(on ? `${s.desc} 연결을 시작했습니다.` : `${s.desc} 연결을 끊었습니다.`)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const columns: Column<VpnServer>[] = [
    {
      key: 'name',
      header: '이름',
      render: (s) => (
        <div className="cell-main">
          <strong>{s.desc}</strong>
          <span className="cell-sub">{s.proto === 'openvpn' ? fileName(s.server) : s.server}</span>
        </div>
      ),
      sort: (s) => s.desc,
    },
    { key: 'proto', header: '유형', render: (s) => <Tag>{protoLabel[s.proto] ?? s.proto}</Tag>, sort: (s) => s.proto },
    {
      key: 'st',
      header: '상태',
      render: (s) => {
        const st = statusById.get(s.id)
        const m = statusMeta[st?.status ?? ''] ?? { tone: 'idle' as const, label: '확인 중' }
        return (
          <div className="cell-main">
            <Status tone={m.tone}>{m.label}</Status>
            {st?.status === 'connected' && (
              <span className="cell-sub num">
                {st.hisaddr ? `${st.hisaddr} · ` : ''}
                {st.timestamp ? formatDuration(Date.now() / 1000 - st.timestamp) : ''}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'tr',
      header: '업로드 / 다운로드',
      align: 'right',
      render: (s) => {
        const t = statusById.get(s.id)?.traffic
        return t ? <span className="num">{formatBytes(t.tx_bytes ?? 0)} / {formatBytes(t.rx_bytes ?? 0)}</span> : '—'
      },
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (s) => {
        const st = statusById.get(s.id)?.status
        const live = st === 'connected' || st === 'connecting'
        return (
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Button size="s" tone={live ? 'secondary' : 'primary'} busy={busy === s.id} onClick={() => connect(s, !live)}>
              {live ? '연결 해제' : '연결'}
            </Button>
          </span>
        )
      },
    },
  ]

  return (
    <Section title={<><Term k="vpnClient">VPN</Term> 서버</>} description="공유기가 연결할 외부 VPN 서버입니다.">
      {wgCount > 0 && (
        <Notice tone="info">WireGuard 서버 {wgCount}개는 WireGuard 화면의 ‘다른 WireGuard 서버에 연결’에서 관리합니다.</Notice>
      )}
      <CrudList<VpnServer, ServerDraft>
        rows={servers.data ? rows : undefined}
        loading={servers.isLoading}
        error={servers.error}
        onRetry={() => servers.refetch()}
        columns={columns}
        rowKey={(s) => String(s.id)}
        itemLabel={(s) => s.desc}
        addLabel="서버 추가"
        empty={<Empty title="등록된 VPN 서버가 없습니다.">서버 추가를 누르고 VPN 업체나 회사에서 받은 주소·계정(또는 .ovpn 파일)을 넣으세요.</Empty>}
        newDraft={() => ({ proto: 'l2tp', desc: '', server: '', user: '', passwd: '', secret: '', keep: true, defgw: false, mtu: '', mru: '', file: null })}
        toDraft={(s) => ({
          proto: s.proto === 'wireguard' ? 'l2tp' : s.proto,
          desc: s.desc,
          server: s.server,
          user: s.user ?? '',
          passwd: s.passwd ?? '',
          secret: s.secret ?? '',
          keep: !!s.keep,
          defgw: !!s.defgw,
          mtu: s.mtu ? String(s.mtu) : '',
          mru: s.mru ? String(s.mru) : '',
          file: null,
        })}
        validate={(d) => {
          if (!d.desc.trim()) return '이름을 입력하세요.'
          if (d.proto === 'openvpn') {
            if (!d.file && !d.server) return '서버 설정 파일(.ovpn)을 고르세요.'
            if (d.file && /[\s/]/.test(d.file.name)) return '설정 파일 이름에 빈칸이나 / 가 없어야 합니다. 파일 이름을 바꿔 다시 고르세요.'
            return null
          }
          if (!d.server.trim()) return '서버 주소를 입력하세요.'
          if (!d.user) return '계정을 입력하세요.'
          if (!d.passwd) return '암호를 입력하세요.'
          if (d.proto === 'l2tp' && !d.secret) return '비밀키를 입력하세요.'
          return null
        }}
        renderForm={(d, set, mode) => (
          <>
            {mode === 'create' ? (
              <Field label="유형">
                <Segmented
                  label="VPN 유형"
                  value={d.proto}
                  onChange={(v) => set('proto', v)}
                  options={[
                    { value: 'l2tp', label: 'L2TP' },
                    { value: 'pptp', label: 'PPTP' },
                    { value: 'openvpn', label: 'OpenVPN' },
                  ]}
                />
              </Field>
            ) : (
              <Field label="유형">
                <Tag>{protoLabel[d.proto]}</Tag>
              </Field>
            )}
            <Field label="이름" htmlFor="vc-desc">
              <TextInput id="vc-desc" value={d.desc} onChange={(e) => set('desc', e.target.value)} />
            </Field>
            {d.proto === 'openvpn' ? (
              <Field
                label="서버 설정 파일"
                hint={d.server && !d.file ? `지금 파일: ${fileName(d.server)} — 바꿀 때만 새로 고르세요.` : 'VPN 업체에서 받은 .ovpn 파일'}
                htmlFor="vc-file"
              >
                <input
                  id="vc-file"
                  type="file"
                  accept=".ovpn,.conf,text/plain"
                  className="input"
                  onChange={(e) => set('file', e.target.files?.[0] ?? null)}
                />
              </Field>
            ) : (
              <Field label="서버 주소" hint="Host URL 또는 IP 주소" htmlFor="vc-server">
                <TextInput id="vc-server" value={d.server} onChange={(e) => set('server', e.target.value.trim())} />
              </Field>
            )}
            <Field label="계정" htmlFor="vc-user">
              <TextInput id="vc-user" autoComplete="off" value={d.user} onChange={(e) => set('user', e.target.value)} />
            </Field>
            <Field label="암호" htmlFor="vc-pw">
              <SecretInput id="vc-pw" label="암호" value={d.passwd} onChange={(e) => set('passwd', e.target.value)} />
            </Field>
            {d.proto === 'l2tp' && (
              <Field label="비밀키" htmlFor="vc-secret">
                <SecretInput id="vc-secret" label="비밀키" value={d.secret} onChange={(e) => set('secret', e.target.value)} />
              </Field>
            )}
            {d.proto !== 'openvpn' && (
              <Field label={<><Term k="mtu">MTU</Term> / MRU</>} hint="비워 두면 공유기 기본값을 씁니다.">
                <div className="vu-pair">
                  <TextInput aria-label="MTU" inputMode="numeric" className="num" value={d.mtu} suffix="MTU" onChange={(e) => set('mtu', e.target.value.replace(/\D/g, ''))} />
                  <TextInput aria-label="MRU" inputMode="numeric" className="num" value={d.mru} suffix="MRU" onChange={(e) => set('mru', e.target.value.replace(/\D/g, ''))} />
                </div>
              </Field>
            )}
            <div className="vu-check-list">
              <Checkbox checked={d.keep} onChange={(v) => set('keep', v)} label="연결 유지 (끊기면 다시 연결)" />
              <Checkbox checked={d.defgw} onChange={(v) => set('defgw', v)} label="이 VPN 을 기본 게이트웨이로 사용" />
            </div>
          </>
        )}
        onCreate={async (d) => {
          await saveServer(d)
          await invalidate('vpncli/server/list', 'vpncli/status/list')
        }}
        onUpdate={async (d, o) => {
          await saveServer(d, o.id)
          await invalidate('vpncli/server/list', 'vpncli/status/list')
        }}
        onDelete={async (list) => {
          await rpc('vpncli/server/remove', list.map((s) => s.id))
          await invalidate('vpncli/server/list', 'vpncli/status/list', 'vpncli/filter/list')
        }}
      />
    </Section>
  )
}

/* ---------- 규칙: 어떤 기기를 VPN 으로 보낼지 ---------- */

interface FilterDraft {
  desc: string
  vpn_id: number
  src: string
  src_excpt: boolean
  target: string
  target_excpt: boolean
  nlock: boolean
  idx: number
}

function addrError(v: string, allowMac: boolean): string | null {
  const s = v.trim()
  if (!s) return null
  if (allowMac && isValidMac(s)) return null
  const [ip, bits] = s.split('/')
  if (!isValidIPv4(ip)) return allowMac ? 'IP 주소, IP/대역 또는 MAC 주소로 입력하세요.' : 'IP 주소 또는 IP/대역으로 입력하세요.'
  if (bits !== undefined && !(/^\d{1,2}$/.test(bits) && Number(bits) <= 32)) return '대역은 0~32 사이 숫자입니다. 예: 192.168.0.0/24'
  return null
}

function FilterSection({ servers }: { servers: VpnServer[] }) {
  const filters = useRpc<VpnFilter[]>('vpncli/filter/list')
  const stations = useRpc<Station[]>('network/interface/lan/stations')
  const invalidate = useInvalidate()
  const serverName = (id: number) => servers.find((s) => s.id === id)?.desc ?? `VPN #${id}`
  const stationLabel = (v: string) => {
    const st = stations.data?.find((s) => s.info.ip === v || s.mac.toUpperCase() === v.toUpperCase())
    return st ? st.info.name || st.info.product_name || '' : ''
  }
  const rows = filters.data ?? []
  const options = servers.filter((s) => s.id > 0).map((s) => ({ value: s.id, label: `${s.desc} (${protoLabel[s.proto] ?? s.proto})` }))

  const describe = (v: string, excpt: boolean, all: string) => {
    if (!v) return all
    const name = stationLabel(v)
    return (
      <span>
        {excpt && <Tag tone="yellow">제외</Tag>} <span className="num">{v}</span>
        {name ? <span className="cell-sub"> {name}</span> : null}
      </span>
    )
  }

  const columns: Column<VpnFilter>[] = [
    { key: 'n', header: '순서', render: (f) => <span className="num">{rows.indexOf(f) + 1}</span>, width: '64px' },
    { key: 'desc', header: '이름', render: (f) => <strong>{f.desc}</strong> },
    { key: 'vpn', header: 'VPN', render: (f) => serverName(f.vpn_id) },
    { key: 'src', header: <Term k="privateIp">기기</Term>, render: (f) => describe(f.src, f.src_excpt, '모든 기기') },
    { key: 'dst', header: '목적지', render: (f) => describe(f.target, f.target_excpt, '모든 목적지') },
    { key: 'lock', header: '네트워크 잠금', render: (f) => (f.nlock ? <Status tone="info">켜짐</Status> : <Status tone="idle">꺼짐</Status>) },
  ]

  return (
    <Section
      title={<><Term k="vpn">VPN</Term> 으로 보낼 기기</>}
      description="위에서부터 차례로 맞춰 보고, 맞는 기기·목적지의 트래픽을 고른 VPN 으로 보냅니다. 규칙에 없는 트래픽은 평소대로 나갑니다."
    >
      <datalist id="vc-stations">
        {(stations.data ?? []).map((s) => (
          <option key={s.mac} value={s.info.ip || s.mac}>
            {s.info.name || s.info.product_name || s.mac}
          </option>
        ))}
      </datalist>
      <CrudList<VpnFilter, FilterDraft>
        rows={filters.data}
        loading={filters.isLoading}
        error={filters.error}
        onRetry={() => filters.refetch()}
        columns={columns}
        rowKey={(f) => String(f.id)}
        itemLabel={(f) => f.desc}
        addLabel="규칙 추가"
        empty={<Empty title="규칙이 없습니다.">규칙 추가를 눌러 어떤 기기를 어느 VPN 으로 보낼지 정하세요. VPN 서버를 먼저 등록해야 합니다.</Empty>}
        newDraft={
          options.length
            ? () => ({ desc: '', vpn_id: options[0].value, src: '', src_excpt: false, target: '', target_excpt: false, nlock: false, idx: -1 })
            : undefined
        }
        toDraft={(f) => ({ ...f, idx: rows.indexOf(f) })}
        validate={(d) => {
          if (!d.desc.trim()) return '이름을 입력하세요.'
          if (!servers.some((s) => s.id === d.vpn_id)) return 'VPN 서버를 고르세요.'
          return addrError(d.src, true) ?? addrError(d.target, false)
        }}
        renderForm={(d, set) => (
          <>
            <Field label="이름" htmlFor="vf-desc">
              <TextInput id="vf-desc" value={d.desc} onChange={(e) => set('desc', e.target.value)} />
            </Field>
            <Field label="VPN" htmlFor="vf-vpn">
              <Select id="vf-vpn" value={d.vpn_id} options={options} onChange={(e) => set('vpn_id', Number(e.target.value))} />
            </Field>
            <Field label="기기" hint="비우면 모든 기기. IP, IP/대역(예: 192.168.0.0/24) 또는 MAC 주소" htmlFor="vf-src">
              <TextInput id="vf-src" list="vc-stations" value={d.src} placeholder="모든 기기" onChange={(e) => set('src', e.target.value.trim())} />
            </Field>
            {d.src && <Checkbox checked={d.src_excpt} onChange={(v) => set('src_excpt', v)} label="이 기기만 빼고 나머지 모두" />}
            <Field label="목적지" hint="비우면 모든 목적지. IP 또는 IP/대역" htmlFor="vf-dst">
              <TextInput id="vf-dst" value={d.target} placeholder="모든 목적지" onChange={(e) => set('target', e.target.value.trim())} />
            </Field>
            {d.target && <Checkbox checked={d.target_excpt} onChange={(v) => set('target_excpt', v)} label="이 목적지만 빼고 나머지 모두" />}
            <Checkbox checked={d.nlock} onChange={(v) => set('nlock', v)} label="네트워크 잠금 — VPN 이 끊기면 이 기기의 인터넷도 막기" />
            {d.nlock && (
              <Notice tone="warn">VPN 이 끊긴 동안 이 규칙에 맞는 기기는 인터넷을 쓸 수 없습니다.</Notice>
            )}
          </>
        )}
        onCreate={async (d) => {
          await rpc('vpncli/filter/set', {
            vpn_id: d.vpn_id,
            src: d.src.trim(),
            src_excpt: !!d.src.trim() && d.src_excpt,
            target: d.target.trim(),
            target_excpt: !!d.target.trim() && d.target_excpt,
            desc: d.desc.trim(),
            nlock: d.nlock,
          })
          await invalidate('vpncli/filter/list')
        }}
        onUpdate={async (d, o) => {
          await rpc('vpncli/filter/set', {
            id: o.id,
            vpn_id: d.vpn_id,
            src: d.src.trim(),
            src_excpt: !!d.src.trim() && d.src_excpt,
            target: d.target.trim(),
            target_excpt: !!d.target.trim() && d.target_excpt,
            desc: d.desc.trim(),
            nlock: d.nlock,
            new_idx: String(d.idx + 1),
          })
          await invalidate('vpncli/filter/list')
        }}
        onDelete={async (list) => {
          await rpc('vpncli/filter/remove', list.map((f) => f.id))
          await invalidate('vpncli/filter/list')
        }}
      />
    </Section>
  )
}

/* ---------- 미꾸라지 VPN ---------- */

interface MudfishConfig {
  run: boolean
  port?: number
}

const mudfishStatus: Record<string, { tone: StatusTone; label: string }> = {
  none: { tone: 'idle', label: '꺼짐' },
  updating: { tone: 'warn', label: '최신 버전 확인 중' },
  'failed to update': { tone: 'bad', label: '최신 버전 확인 실패 — 인터넷 연결을 확인하세요' },
  downloading: { tone: 'warn', label: '업데이트 받는 중' },
  'failed to download': { tone: 'bad', label: '다운로드 실패 — 인터넷 연결을 확인하세요' },
  terminating: { tone: 'warn', label: '종료 중' },
  ready: { tone: 'ok', label: '실행 중' },
}

function MudfishSection() {
  const cfg = useConfig<MudfishConfig>('mudfish/config', {
    toParams: (d) => ({ run: d.run }),
    invalidate: ['mudfish/status'],
  })
  const st = useRpc<string>('mudfish/status', undefined, { refetchInterval: 5_000 })
  const lan = useRpc<{ ip?: string }>('network/interface/lan/info')
  const meta = mudfishStatus[st.data ?? ''] ?? { tone: 'idle' as const, label: st.data ?? '확인 중' }
  const port = cfg.original?.port
  const webui = lan.data?.ip && port && port > 0 ? `http://${lan.data.ip}:${port}` : null
  return (
    <Section title="미꾸라지 VPN" description="미꾸라지(Mudfish) 게임 가속 VPN 을 공유기에서 돌립니다. 계정·노드 설정은 미꾸라지 설정 페이지에서 합니다.">
      <ConfigForm cfg={cfg}>
        {(d, c) => (
          <>
            <Field label="사용" inline>
              <Switch checked={!!d.run} onChange={(v) => c.set('run', v)} label={d.run ? '켜짐' : '꺼짐'} />
            </Field>
            <Field label="상태" inline>
              <Status tone={meta.tone}>{meta.label}</Status>
            </Field>
            {webui && st.data === 'ready' && (
              <Field label="설정 페이지" hint="집 네트워크 안에서만 열립니다." inline>
                <a href={webui} target="_blank" rel="noreferrer" className="num">
                  {webui}
                </a>
              </Field>
            )}
          </>
        )}
      </ConfigForm>
    </Section>
  )
}
