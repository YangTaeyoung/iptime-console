import { useState } from 'react'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ActionButton, ConfigForm, CrudList, Page, useConfig, type Column } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Button, Dialog, Field, Notice, Section, Segmented, Status, Switch, TextInput, Checkbox, Empty } from '../../components/ui'
import { formatBytes, isValidIPv4 } from '../../lib/format'
import { toast } from '../../components/toast'
import { ConfBlock, KeyText, SecretInput, agoLabel, toInt, useInvalidate, WG_KEY_RE } from './shared'
import './vpn.css'

interface WgServer {
  active: boolean
  nat: boolean
  public_key?: string
  address: string
  port: number
}

interface WgPeer {
  name: string
  public_key: string
  peer_ip: string
  psk?: string
  private_key?: string
  last_handshake?: number
}

interface WgClient {
  id: number
  rule_id?: number
  name: string
  active: boolean
  public_key?: string
  server_key: string
  address: string
  endpoint: string
  keep_alive?: number
  psk?: string
  last_handshake?: number
  tx?: number
  rx?: number
}

const HANDSHAKE_FRESH = 180

function handshakeStatus(sec: number | undefined) {
  if (sec == null || sec < 0) return <Status tone="idle">연결 기록 없음</Status>
  if (sec <= HANDSHAKE_FRESH) return <Status tone="ok">연결됨 · {agoLabel(sec)}</Status>
  return <Status tone="idle">{agoLabel(sec)}</Status>
}

export default function WireGuard() {
  return (
    <Page
      title="WireGuard"
      description="밖에서 집 네트워크로 안전하게 들어오는 VPN 입니다. 휴대폰·노트북에 WireGuard 앱을 깔고 피어 설정 파일을 넣으면 연결됩니다."
    >
      <ServerSection />
      <PeerSection />
      <ClientSection />
    </Page>
  )
}

/* ---------- 서버 ---------- */

function ServerSection() {
  const invalidate = useInvalidate()
  const cfg = useConfig<WgServer>('wg/server/show', {
    writeMethod: 'wg/server/set',
    toParams: (d) => {
      if (!d.active) return { active: false }
      const p: Record<string, unknown> = { active: true, nat: d.nat }
      if (d.address && d.address !== '0.0.0.0') p.address = d.address
      p.port = Number(d.port)
      return p
    },
    invalidate: ['wg/peer/show'],
  })
  return (
    <Section
      title={<><Term k="wireguard">WireGuard</Term> 서버</>}
      description="공유기가 VPN 서버가 되어 피어(접속할 기기)를 받습니다."
      actions={
        <ActionButton
          label="설정 초기화"
          tone="danger"
          method="wg/server/clear"
          confirmTitle="WireGuard 설정을 초기화할까요?"
          confirmBody={
            <p>
              서버 키와 등록된 피어가 모두 지워집니다. 지금 WireGuard 로 연결된 기기는 끊기고, 기기마다 새 설정 파일을 다시 넣어야
              합니다.
            </p>
          }
          done="WireGuard 설정을 초기화했습니다."
          onDone={() => invalidate('wg/server/show', 'wg/peer/show')}
        />
      }
    >
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) =>
          o.active && !d.active
            ? 'WireGuard 서버를 끄면 지금 VPN 으로 연결된 모든 피어의 연결이 끊깁니다.'
            : o.active && (d.port !== o.port || d.address !== o.address)
              ? '포트나 인터페이스 주소를 바꾸면 이미 나눠 준 피어 설정 파일이 맞지 않게 되어, 기기마다 설정을 고쳐야 다시 연결됩니다.'
              : null
        }
      >
        {(d, c) => (
          <>
            <Field label="서버 사용" inline>
              <Switch checked={!!d.active} onChange={(v) => c.set('active', v)} label={d.active ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.active ? '' : 'vu-dim'} aria-disabled={!d.active}>
              <Field label={<Term k="port">포트</Term>} hint="외부에서 공유기로 들어올 UDP 포트입니다." inline htmlFor="wg-port">
                <TextInput
                  id="wg-port"
                  inputMode="numeric"
                  className="num"
                  value={d.port ? String(d.port) : ''}
                  onChange={(e) => c.set('port', toInt(e.target.value.replace(/\D/g, '')))}
                />
              </Field>
              <Field label="인터페이스 주소" hint="VPN 안에서 공유기가 쓰는 주소입니다. 피어는 같은 /24 대역에서 주소를 받습니다." inline htmlFor="wg-addr">
                <TextInput
                  id="wg-addr"
                  className="num"
                  value={d.address === '0.0.0.0' ? '' : d.address ?? ''}
                  placeholder="예: 10.0.0.1"
                  onChange={(e) => c.set('address', e.target.value.trim())}
                />
              </Field>
              <Field label="VPN 내부 통신" hint="켜면 피어끼리도 서로 보입니다." inline>
                <Switch checked={!!d.nat} onChange={(v) => c.set('nat', v)} label={d.nat ? '허용' : '막음'} />
              </Field>
              <Field label={<Term k="publicKey">서버 공개 키</Term>} hint="수동으로 피어를 만들 때 기기 쪽 설정에 넣는 값입니다." inline>
                <KeyText value={c.original?.public_key} label="서버 공개 키" />
              </Field>
            </div>
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

/* ---------- 피어 ---------- */

interface PeerDraft {
  mode: 'auto' | 'manual'
  name: string
  peer_ip: string
  public_key: string
  psk: string
}

function buildPeerConf(peer: WgPeer, serverKey: string, endpointHost: string, port: number, dns: string): string {
  const lines = [
    '[Interface]',
    `PrivateKey = ${peer.private_key ?? ''}`,
    `Address = ${peer.peer_ip}/24`,
    ...(dns ? [`DNS = ${dns}`] : []),
    '',
    '[Peer]',
    `PublicKey = ${serverKey}`,
    'AllowedIPs = 0.0.0.0/0',
    `Endpoint = ${endpointHost}:${port}`,
  ]
  if (peer.psk) lines.push(`PresharedKey = ${peer.psk}`)
  return lines.join('\n') + '\n'
}

function PeerSection() {
  const server = useRpc<WgServer>('wg/server/show')
  const peers = useRpc<WgPeer[]>('wg/peer/show', undefined, { refetchInterval: 30_000 })
  const ext = useRpc<{ extern_addr?: string }>('network/info', ['extern_addr'])
  const dns = useRpc<string[]>('network/dns/info')
  const invalidate = useInvalidate()
  const [created, setCreated] = useState<WgPeer | null>(null)

  const running = !!server.data?.active
  const extAddr = ext.data?.extern_addr ?? ''
  const createdConf =
    created && server.data
      ? buildPeerConf(created, server.data.public_key ?? '', extAddr, server.data.port, dns.data?.[0] ?? '')
      : ''

  const columns: Column<WgPeer>[] = [
    { key: 'name', header: '이름', render: (p) => <strong>{p.name}</strong>, sort: (p) => p.name },
    { key: 'ip', header: '피어 IP', render: (p) => <span className="num">{p.peer_ip}</span>, sort: (p) => p.peer_ip.split('.').map((x) => x.padStart(3, '0')).join('.') },
    { key: 'key', header: <Term k="publicKey">공개 키</Term>, render: (p) => <span className="mono">{p.public_key.slice(0, 10)}…</span> },
    {
      key: 'hs',
      header: <Term k="handshake">마지막 연결</Term>,
      render: (p) => handshakeStatus(p.last_handshake),
      sort: (p) => (p.last_handshake == null ? Number.MAX_SAFE_INTEGER : p.last_handshake),
    },
  ]

  return (
    <Section title={<Term k="peer">피어</Term>} description="이 공유기로 VPN 연결할 기기입니다. 기기마다 하나씩 만듭니다.">
      {!server.isLoading && !running && (
        <Notice tone="warn" title="WireGuard 서버가 꺼져 있습니다">
          위에서 서버를 켜야 피어를 추가하거나 고칠 수 있습니다.
        </Notice>
      )}
      <CrudList<WgPeer, PeerDraft>
        rows={peers.data}
        loading={peers.isLoading}
        error={peers.error}
        onRetry={() => peers.refetch()}
        columns={columns}
        rowKey={(p) => p.public_key}
        itemLabel={(p) => p.name}
        addLabel="피어 추가"
        empty={<Empty title="등록된 피어가 없습니다.">피어 추가를 누르면 휴대폰·노트북에 넣을 설정 파일을 만들어 줍니다.</Empty>}
        newDraft={running ? () => ({ mode: 'auto', name: '', peer_ip: '', public_key: '', psk: '' }) : undefined}
        toDraft={(p) => ({ mode: 'manual', name: p.name, peer_ip: p.peer_ip, public_key: p.public_key, psk: p.psk ?? '' })}
        validate={(d) => {
          if (!d.name.trim()) return '이름을 입력하세요.'
          if (d.mode === 'auto') return extAddr ? null : '공유기의 외부 주소를 확인하지 못해 자동 설정 파일을 만들 수 없습니다. DDNS 나 인터넷 연결을 확인하세요.'
          if (!isValidIPv4(d.peer_ip.trim())) return '피어 IP 형식이 잘못되었습니다. 예: 10.0.0.2'
          if (!WG_KEY_RE.test(d.public_key.trim())) return '공개 키는 44글자 Base64 값입니다.'
          if (d.psk && !WG_KEY_RE.test(d.psk.trim())) return '사전 공유 키는 44글자 Base64 값입니다.'
          return null
        }}
        renderForm={(d, set, mode) => (
          <>
            {mode === 'create' && (
              <Field label="만드는 방법">
                <Segmented
                  label="피어 만드는 방법"
                  value={d.mode}
                  onChange={(v) => set('mode', v)}
                  options={[
                    { value: 'auto', label: '자동 (공유기가 키 생성)' },
                    { value: 'manual', label: '수동 (공개 키 입력)' },
                  ]}
                />
              </Field>
            )}
            <Field label="이름" htmlFor="peer-name">
              <TextInput id="peer-name" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="예: 내 휴대폰" autoFocus />
            </Field>
            {d.mode === 'auto' ? (
              <Notice tone="info">
                공유기가 키쌍과 주소를 만들어 주고, 추가가 끝나면 기기에 넣을 설정 파일을 보여 줍니다. 개인 키가 들어 있는 이 파일은 그때 한 번만
                받을 수 있습니다.
              </Notice>
            ) : (
              <>
                <Field label="피어 IP" hint="서버 인터페이스 주소와 같은 /24 대역" htmlFor="peer-ip">
                  <TextInput id="peer-ip" className="num" value={d.peer_ip} onChange={(e) => set('peer_ip', e.target.value.trim())} />
                </Field>
                <Field label="피어 공개 키" hint={mode === 'edit' ? '공개 키는 피어를 구분하는 값이라 바꿀 수 없습니다. 바꾸려면 새로 추가하세요.' : '기기의 WireGuard 앱에 보이는 공개 키'} htmlFor="peer-key">
                  <TextInput
                    id="peer-key"
                    className="mono"
                    value={d.public_key}
                    readOnly={mode === 'edit'}
                    onChange={(e) => set('public_key', e.target.value.trim())}
                  />
                </Field>
                <Field label="사전 공유 키 (선택)" htmlFor="peer-psk">
                  <SecretInput id="peer-psk" label="사전 공유 키" value={d.psk} onChange={(e) => set('psk', e.target.value.trim())} />
                </Field>
              </>
            )}
          </>
        )}
        onCreate={async (d) => {
          if (d.mode === 'auto') {
            const r = await rpc<WgPeer>('wg/peer/add', { name: d.name.trim() })
            await invalidate('wg/peer/show')
            if (r) setCreated(r)
            return r
          }
          const r = await rpc('wg/peer/add', { name: d.name.trim(), peer_ip: d.peer_ip.trim(), public_key: d.public_key.trim(), psk: d.psk.trim() })
          await invalidate('wg/peer/show')
          return r
        }}
        onUpdate={async (d, o) => {
          await rpc('wg/peer/change', { id: o.public_key, name: d.name.trim(), peer_ip: d.peer_ip.trim(), public_key: o.public_key, psk: d.psk.trim() })
          await invalidate('wg/peer/show')
        }}
        onDelete={async (rows) => {
          await rpc('wg/peer/del', rows.map((r) => r.public_key))
          await invalidate('wg/peer/show')
        }}
      />
      <Dialog
        open={created !== null}
        onClose={() => setCreated(null)}
        title={`${created?.name ?? ''} 피어 설정 파일`}
        actions={<Button tone="primary" onClick={() => setCreated(null)}>다 받았습니다</Button>}
      >
        <div className="form-stack">
          <Notice tone="warn" title="지금만 받을 수 있습니다">
            이 창을 닫으면 개인 키를 다시 볼 수 없습니다. 기기의 WireGuard 앱에서 파일을 가져오거나 내용을 붙여 넣으세요.
          </Notice>
          {createdConf && <ConfBlock text={createdConf} filename={`${created?.name || 'peer'}.conf`} />}
        </div>
      </Dialog>
    </Section>
  )
}

/* ---------- 클라이언트 (공유기 → 다른 WireGuard 서버) ---------- */

interface ClientDraft {
  name: string
  endpoint: string
  server_key: string
  addr: string
  mask: string
  private_key: string
  psk: string
  keep_alive: string
  active: boolean
  rule: boolean
  importText: string
}

function splitAddr(a: string): [string, string] {
  const [ip, mask] = (a ?? '').split('/')
  return [ip ?? '', mask ?? '']
}

/** wg-quick 형식 설정 파일에서 클라이언트 항목을 뽑는다 */
function parseConf(text: string): Partial<ClientDraft> | null {
  const get = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*(.+?)\\s*$`, 'mi').exec(text)?.[1]
  const pk = get('PrivateKey')
  const pub = get('PublicKey')
  const ep = get('Endpoint')
  if (!pk && !pub && !ep) return null
  const addr = get('Address')?.split(',')[0].trim() ?? ''
  const [ip, mask] = splitAddr(addr)
  const out: Partial<ClientDraft> = {}
  if (pk) out.private_key = pk
  if (pub) out.server_key = pub
  if (ep) out.endpoint = ep
  if (ip) out.addr = ip
  if (mask) out.mask = mask
  const psk = get('PresharedKey')
  if (psk) out.psk = psk
  const ka = get('PersistentKeepalive')
  if (ka) out.keep_alive = ka
  return out
}

function clientParams(d: ClientDraft) {
  const p: Record<string, unknown> = {
    name: d.name.trim(),
    server_key: d.server_key.trim(),
    address: `${d.addr.trim()}/${d.mask.trim()}`,
    endpoint: d.endpoint.trim(),
    active: d.active,
  }
  if (d.private_key.trim()) p.private_key = d.private_key.trim()
  p.psk = d.psk.trim()
  p.keep_alive = toInt(d.keep_alive, 0)
  return p
}

function ClientSection() {
  const list = useRpc<WgClient[]>('wg/client/show', undefined, { refetchInterval: 15_000 })
  const invalidate = useInvalidate()
  const [busyId, setBusyId] = useState<number | null>(null)

  const toggle = async (c: WgClient) => {
    setBusyId(c.id)
    try {
      await rpc('wg/client/change', { id: c.id, active: !c.active })
      await invalidate('wg/client/show', 'vpncli/status/list')
      toast(c.active ? `${c.name} 연결을 껐습니다.` : `${c.name} 연결을 켰습니다.`)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusyId(null)
    }
  }

  const columns: Column<WgClient>[] = [
    { key: 'name', header: '이름', render: (c) => <strong>{c.name}</strong>, sort: (c) => c.name },
    { key: 'ep', header: '서버 주소', render: (c) => <span className="num">{c.endpoint}</span> },
    { key: 'addr', header: '클라이언트 주소', render: (c) => <span className="num">{c.address}</span> },
    {
      key: 'st',
      header: '상태',
      render: (c) => (c.active ? handshakeStatus(c.last_handshake) : <Status tone="idle">꺼짐</Status>),
    },
    {
      key: 'tr',
      header: '트래픽 ↑ / ↓',
      align: 'right',
      render: (c) => (
        <span className="num">
          {formatBytes(c.tx ?? 0)} / {formatBytes(c.rx ?? 0)}
        </span>
      ),
    },
    {
      key: 'on',
      header: '사용',
      render: (c) => (
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Switch checked={c.active} disabled={busyId === c.id} onChange={() => toggle(c)} label={<span className="sr-only">{c.name} 사용</span>} />
        </span>
      ),
    },
  ]

  return (
    <Section
      title={<>다른 <Term k="wireguard">WireGuard</Term> 서버에 연결</>}
      description="공유기가 클라이언트가 되어 외부의 WireGuard 서버(회사·VPN 업체 등)에 연결합니다. 어떤 기기를 이 연결로 보낼지는 VPN 클라이언트 화면의 규칙에서 정합니다."
    >
      <CrudList<WgClient, ClientDraft>
        rows={list.data}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        columns={columns}
        rowKey={(c) => String(c.id)}
        itemLabel={(c) => c.name}
        addLabel="서버 추가"
        empty={<Empty title="등록된 서버가 없습니다.">서버 추가를 누르고 상대 서버에서 받은 설정 파일 내용을 붙여 넣으세요.</Empty>}
        newDraft={() => ({
          name: '',
          endpoint: '',
          server_key: '',
          addr: '',
          mask: '24',
          private_key: '',
          psk: '',
          keep_alive: '25',
          active: true,
          rule: false,
          importText: '',
        })}
        toDraft={(c) => {
          const [addr, mask] = splitAddr(c.address)
          return {
            name: c.name,
            endpoint: c.endpoint,
            server_key: c.server_key,
            addr,
            mask,
            private_key: '',
            psk: c.psk ?? '',
            keep_alive: c.keep_alive != null && c.keep_alive >= 0 ? String(c.keep_alive) : '',
            active: c.active,
            rule: false,
            importText: '',
          }
        }}
        validate={(d) => {
          if (!d.name.trim()) return '이름을 입력하세요.'
          if (!/^[^\s:]+:\d{1,5}$/.test(d.endpoint.trim())) return '서버 주소를 주소:포트 형식으로 입력하세요. 예: vpn.example.com:51820'
          if (!WG_KEY_RE.test(d.server_key.trim())) return '서버 공개 키는 44글자 Base64 값입니다.'
          if (!isValidIPv4(d.addr.trim())) return '클라이언트 주소 형식이 잘못되었습니다. 예: 10.0.0.2'
          if (!d.mask.trim()) return '클라이언트 주소의 대역(예: 24)을 입력하세요.'
          if (d.private_key && !WG_KEY_RE.test(d.private_key.trim())) return '개인 키는 44글자 Base64 값입니다.'
          if (d.psk && !WG_KEY_RE.test(d.psk.trim())) return '사전 공유 키는 44글자 Base64 값입니다.'
          return null
        }}
        renderForm={(d, set, mode) => (
          <>
            {mode === 'create' && (
              <Field label="설정 파일에서 가져오기" hint="서버에서 받은 .conf 내용을 붙여 넣으면 아래 칸을 채웁니다.">
                <textarea
                  className="input mono vu-textarea"
                  rows={4}
                  value={d.importText}
                  onChange={(e) => {
                    set('importText', e.target.value)
                    const parsed = parseConf(e.target.value)
                    if (parsed) for (const [k, v] of Object.entries(parsed)) set(k, v)
                  }}
                />
              </Field>
            )}
            <Field label="이름" htmlFor="wgc-name">
              <TextInput id="wgc-name" value={d.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="서버 주소" hint="주소:포트" htmlFor="wgc-ep">
              <TextInput id="wgc-ep" value={d.endpoint} placeholder="vpn.example.com:51820" onChange={(e) => set('endpoint', e.target.value.trim())} />
            </Field>
            <Field label="서버 공개 키" htmlFor="wgc-skey">
              <TextInput id="wgc-skey" className="mono" value={d.server_key} onChange={(e) => set('server_key', e.target.value.trim())} />
            </Field>
            <Field label="클라이언트 주소" hint="서버가 이 공유기에 정해 준 VPN 안 주소 / 대역">
              <div className="vu-pair">
                <TextInput aria-label="클라이언트 IP" className="num" value={d.addr} placeholder="10.0.0.2" onChange={(e) => set('addr', e.target.value.trim())} />
                <TextInput aria-label="대역" className="num" value={d.mask} placeholder="24" onChange={(e) => set('mask', e.target.value.trim())} />
              </div>
            </Field>
            {mode === 'create' && (
              <Field label="개인 키 (선택)" hint="비워 두면 공유기가 새로 만듭니다. 그때는 추가 후 목록의 클라이언트 공개 키를 서버에 등록하세요." htmlFor="wgc-pk">
                <SecretInput id="wgc-pk" label="개인 키" value={d.private_key} onChange={(e) => set('private_key', e.target.value.trim())} />
              </Field>
            )}
            <Field label="사전 공유 키 (선택)" htmlFor="wgc-psk">
              <SecretInput id="wgc-psk" label="사전 공유 키" value={d.psk} onChange={(e) => set('psk', e.target.value.trim())} />
            </Field>
            <Field label="연결 유지" hint="초 단위. 0 이면 보내지 않습니다." htmlFor="wgc-ka">
              <TextInput id="wgc-ka" inputMode="numeric" className="num" value={d.keep_alive} suffix="초" onChange={(e) => set('keep_alive', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="사용">
              <Switch checked={d.active} onChange={(v) => set('active', v)} label={d.active ? '켜짐' : '꺼짐'} />
            </Field>
            {mode === 'create' && (
              <Checkbox checked={d.rule} onChange={(v) => set('rule', v)} label="모든 기기의 모든 트래픽이 이 VPN 을 거치도록 규칙 만들기" />
            )}
          </>
        )}
        onCreate={async (d) => {
          const r = await rpc<{ rule_id?: number; name?: string } | null>('wg/client/add', clientParams(d))
          if (d.rule && r && typeof r.rule_id === 'number' && r.rule_id !== -1) {
            await rpc('vpncli/filter/set', {
              id: 1000 + r.rule_id,
              vpn_id: r.rule_id,
              desc: `${d.name.trim()}_ALL`,
              new_idx: 1,
              src: '',
              target: '',
            })
          }
          await invalidate('wg/client/show', 'vpncli/server/list', 'vpncli/filter/list')
          return r
        }}
        onUpdate={async (d, o) => {
          await rpc('wg/client/change', { id: o.id, rule_id: o.rule_id, ...clientParams(d) })
          await invalidate('wg/client/show', 'vpncli/server/list')
        }}
        onDelete={async (rows) => {
          await rpc('wg/client/del', rows.map((r) => r.id))
          await invalidate('wg/client/show', 'vpncli/server/list', 'vpncli/filter/list')
        }}
      />
      {list.data && list.data.some((c) => c.public_key) && (
        <div className="kv-list">
          {list.data
            .filter((c) => c.public_key)
            .map((c) => (
              <div key={c.id} className="kv-row">
                <dt>{c.name} 클라이언트 공개 키</dt>
                <dd>
                  <KeyText value={c.public_key} label="클라이언트 공개 키" />
                </dd>
              </div>
            ))}
        </div>
      )}
    </Section>
  )
}
