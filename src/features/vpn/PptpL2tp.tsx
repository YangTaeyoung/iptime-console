import { useState } from 'react'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, useConfig, type Column } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Button, Checkbox, Empty, Field, Notice, Section, Status, Switch, TextInput } from '../../components/ui'
import { isValidIPv4 } from '../../lib/format'
import { toast } from '../../components/toast'
import { SecretInput, toInt, useInvalidate } from './shared'
import './vpn.css'

interface PptpConfig {
  run: boolean
  mppe: boolean
  mtu: number
  mru: number
}

interface L2tpConfig {
  support?: unknown
  run: boolean
  psk: string
  allow_nopsk: boolean
  mtu: number
  mru: number
}

interface PppUser {
  id: string
  pw: string
  ip?: string | null
  connected?: unknown
}

interface PppMax {
  account: number
  connection: number
}

export default function PptpL2tp() {
  return (
    <Page
      title="PPTP · L2TP"
      description="오래된 기기나 운영체제 기본 VPN 으로 집에 들어올 때 씁니다. 새 기기라면 더 안전한 WireGuard 를 권합니다."
    >
      <PptpSection />
      <L2tpSection />
      <AccountSection />
    </Page>
  )
}

function MtuFields<T extends { mtu: number; mru: number }>({ d, set, idp }: { d: T; set: (k: string, v: unknown) => void; idp: string }) {
  return (
    <Field label={<><Term k="mtu">MTU</Term> / MRU</>} hint="보통은 1400 그대로 둡니다." inline>
      <div className="vu-pair">
        <TextInput
          aria-label="MTU"
          id={`${idp}-mtu`}
          inputMode="numeric"
          className="num"
          value={d.mtu ? String(d.mtu) : ''}
          suffix="MTU"
          onChange={(e) => set('mtu', toInt(e.target.value.replace(/\D/g, '')))}
        />
        <TextInput
          aria-label="MRU"
          id={`${idp}-mru`}
          inputMode="numeric"
          className="num"
          value={d.mru ? String(d.mru) : ''}
          suffix="MRU"
          onChange={(e) => set('mru', toInt(e.target.value.replace(/\D/g, '')))}
        />
      </div>
    </Field>
  )
}

const OFF_WARNING = '서버를 끄면 지금 이 방식으로 연결된 VPN 사용자의 연결이 모두 끊깁니다.'

function PptpSection() {
  const cfg = useConfig<PptpConfig>('pptp/server/config', {
    toParams: (d) => ({ run: d.run, mppe: d.mppe, mtu: d.mtu || 1400, mru: d.mru || 1400 }),
  })
  return (
    <Section title={<><Term k="pptp">PPTP</Term> 서버</>} description="TCP 1723 포트를 씁니다.">
      <ConfigForm cfg={cfg} confirm={(d, o) => (o.run && !d.run ? OFF_WARNING : null)}>
        {(d, c) => (
          <>
            <Field label="서버 사용" inline>
              <Switch checked={!!d.run} onChange={(v) => c.set('run', v)} label={d.run ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.run ? '' : 'vu-dim'} aria-disabled={!d.run}>
              <Field label="암호화 (MPPE)" hint="끄면 VPN 안의 내용이 암호화되지 않습니다." inline>
                <Switch checked={!!d.mppe} onChange={(v) => c.set('mppe', v)} label={d.mppe ? '사용' : '사용 안 함'} />
              </Field>
              <MtuFields d={d} set={c.set} idp="pptp" />
            </div>
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

function L2tpSection() {
  const cfg = useConfig<L2tpConfig>('l2tp/server/config', {
    toParams: (d) => ({ run: d.run, psk: d.psk ?? '', allow_nopsk: d.allow_nopsk, mtu: d.mtu || 1400, mru: d.mru || 1400 }),
  })
  return (
    <Section title={<><Term k="l2tp">L2TP</Term>/IPsec 서버</>} description="UDP 500, 4500 포트를 씁니다.">
      <ConfigForm cfg={cfg} confirm={(d, o) => (o.run && !d.run ? OFF_WARNING : null)}>
        {(d, c) => {
          const pskMissing = d.run && !d.allow_nopsk && !(d.psk ?? '').trim()
          return (
            <>
              <Field label="서버 사용" inline>
                <Switch checked={!!d.run} onChange={(v) => c.set('run', v)} label={d.run ? '켜짐' : '꺼짐'} />
              </Field>
              <div className={d.run ? '' : 'vu-dim'} aria-disabled={!d.run}>
                <Field
                  label="비밀키 (PSK)"
                  hint="기기 VPN 설정의 '사전 공유 키'에 같은 값을 넣습니다."
                  error={pskMissing ? '비밀키를 입력하거나, 비밀키 없이 접속 허용을 켜세요.' : undefined}
                  inline
                  htmlFor="l2tp-psk"
                >
                  <SecretInput id="l2tp-psk" label="비밀키" value={d.psk ?? ''} onChange={(e) => c.set('psk', e.target.value)} />
                </Field>
                <Field label="비밀키 없이 접속" hint="켜면 보안이 약해집니다." inline>
                  <Switch checked={!!d.allow_nopsk} onChange={(v) => c.set('allow_nopsk', v)} label={d.allow_nopsk ? '허용' : '막음'} />
                </Field>
                <MtuFields d={d} set={c.set} idp="l2tp" />
              </div>
            </>
          )
        }}
      </ConfigForm>
    </Section>
  )
}

interface AccountDraft {
  id: string
  pw: string
  auto: boolean
  ip: string
}

function isConnected(u: PppUser): boolean {
  return u.connected != null && u.connected !== false && u.connected !== ''
}

function AccountSection() {
  const users = useRpc<PppUser[]>('ppp/user/show', undefined, { refetchInterval: 15_000 })
  const max = useRpc<PppMax>('ppp/user/max')
  const invalidate = useInvalidate()
  const [busy, setBusy] = useState<string | null>(null)

  const disconnect = async (u: PppUser) => {
    setBusy(u.id)
    try {
      await rpc('ppp/user/disconnect', [u.id])
      await invalidate('ppp/user/show')
      toast(`${u.id} 연결을 끊었습니다.`)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const columns: Column<PppUser>[] = [
    { key: 'id', header: 'VPN 접속 계정', render: (u) => <strong>{u.id}</strong>, sort: (u) => u.id },
    { key: 'ip', header: 'VPN 안 주소', render: (u) => (u.ip ? <span className="num">{u.ip}</span> : '자동 할당') },
    {
      key: 'st',
      header: '연결 상태',
      render: (u) =>
        isConnected(u) ? (
          <Status tone="ok">연결됨{typeof u.connected === 'string' ? ` · ${u.connected}` : ''}</Status>
        ) : (
          <Status tone="idle">연결 안 됨</Status>
        ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (u) =>
        isConnected(u) ? (
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Button size="s" busy={busy === u.id} onClick={() => disconnect(u)}>
              연결 끊기
            </Button>
          </span>
        ) : null,
    },
  ]

  return (
    <Section
      title={<><Term k="vpn">VPN</Term> 접속 계정</>}
      description={max.data ? `PPTP·L2TP 로 들어올 때 쓰는 계정입니다. 동시에 ${max.data.connection}명까지 연결할 수 있습니다.` : 'PPTP·L2TP 로 들어올 때 쓰는 계정입니다.'}
    >
      <CrudList<PppUser, AccountDraft>
        rows={users.data}
        loading={users.isLoading}
        error={users.error}
        onRetry={() => users.refetch()}
        columns={columns}
        rowKey={(u) => u.id}
        itemLabel={(u) => u.id}
        addLabel="계정 추가"
        max={max.data?.account}
        empty={<Empty title="접속 계정이 없습니다.">계정 추가를 눌러 VPN 으로 들어올 사람의 아이디와 암호를 만드세요.</Empty>}
        newDraft={() => ({ id: '', pw: '', auto: true, ip: '' })}
        toDraft={(u) => ({ id: u.id, pw: u.pw ?? '', auto: !u.ip, ip: u.ip ?? '' })}
        validate={(d) => {
          if (!d.id.trim()) return '계정을 입력하세요.'
          if (!d.pw) return '암호를 입력하세요.'
          if (!d.auto && !isValidIPv4(d.ip.trim())) return 'VPN 안 주소 형식이 잘못되었습니다. 예: 192.168.0.200'
          return null
        }}
        renderForm={(d, set) => (
          <>
            <Field label="VPN 접속 계정" htmlFor="ppp-id">
              <TextInput id="ppp-id" autoComplete="off" value={d.id} onChange={(e) => set('id', e.target.value)} />
            </Field>
            <Field label="VPN 접속 암호" htmlFor="ppp-pw">
              <SecretInput id="ppp-pw" label="암호" value={d.pw} onChange={(e) => set('pw', e.target.value)} />
            </Field>
            <Checkbox checked={d.auto} onChange={(v) => set('auto', v)} label="VPN 안 주소 자동 할당" />
            {!d.auto && (
              <Field label="VPN 안 주소" hint="집 LAN 대역 안의 비어 있는 주소" htmlFor="ppp-ip">
                <TextInput id="ppp-ip" className="num" value={d.ip} onChange={(e) => set('ip', e.target.value.trim())} />
              </Field>
            )}
            {users.data?.some((u) => u.id === d.id.trim() && isConnected(u)) && (
              <Notice tone="warn">이 계정은 지금 연결되어 있습니다. 저장하면 연결이 끊길 수 있습니다.</Notice>
            )}
          </>
        )}
        onCreate={async (d) => {
          const p: Record<string, unknown> = { id: d.id.trim(), pw: d.pw }
          if (!d.auto) p.ip = d.ip.trim()
          await rpc('ppp/user/add', p)
          await invalidate('ppp/user/show')
        }}
        onUpdate={async (d, o) => {
          await rpc('ppp/user/set', { current: o.id, id: d.id.trim(), pw: d.pw, ip: d.auto ? null : d.ip.trim() })
          await invalidate('ppp/user/show')
        }}
        onDelete={async (rows) => {
          const live = rows.filter(isConnected).map((r) => r.id)
          if (live.length) await rpc('ppp/user/disconnect', live)
          await rpc('ppp/user/del', rows.map((r) => r.id))
          await invalidate('ppp/user/show')
        }}
      />
    </Section>
  )
}
