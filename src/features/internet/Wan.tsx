import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ActionButton, ConfigForm, Page, useConfig } from '../../components/patterns'
import {
  Button,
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
  type StatusTone,
} from '../../components/ui'
import { Icon } from '../../components/icons'
import { useRpc } from '../../api/hooks'
import type { InterfaceInfo } from '../../api/types'
import { formatDuration, isValidMac, normalizeMac } from '../../lib/format'
import { PasswordInput, ipError, sameSubnet, toInt } from './shared'
import { Term } from '../../components/Term'
import './internet.css'

type WanType = 'dhcp' | 'pppoe' | 'static' | 'CON_HUB'

export interface WanConfig {
  enable: boolean
  mac: string
  type: WanType
  dhcp: {
    allow_private: boolean
    link_detect: boolean
    mtu: number
    vendor_class: string
    client_id: string
    client_id_type: string
  }
  pppoe: { id: string; password: string; lcp_period: number; lcp_limit: number; mtu: number }
  static: { ip: string; mask: string; gateway: string; mtu: number }
}

interface WanInfo extends InterfaceInfo {
  org_mac: string
  device?: string
}

export function wanState(info: WanInfo | undefined): { tone: StatusTone; label: string; help?: string } {
  if (!info) return { tone: 'idle', label: '알 수 없음' }
  if (!info.link) return { tone: 'bad', label: 'WAN 포트에 케이블이 연결되지 않음', help: '모뎀과 공유기 WAN 포트 사이 케이블을 확인하세요.' }
  if (info.status === 'suspend') return { tone: 'idle', label: '관리자가 연결을 끊음', help: '아래 "다시 연결"을 누르면 인터넷이 돌아옵니다.' }
  switch (info.protocol_status) {
    case 'ppp_auth_fail':
      return { tone: 'bad', label: 'PPPoE 계정 또는 암호가 틀림', help: '통신사에서 받은 계정과 암호를 다시 입력하세요.' }
    case 'block_by_privateip':
      return { tone: 'bad', label: '사설 IP 할당이 차단됨', help: '상위 장비가 사설 IP 를 주고 있습니다. 필요하면 "사설 IP 할당 허용"을 켜세요.' }
    case 'block_by_same_network':
      return { tone: 'bad', label: '내부 네트워크와 주소 대역이 겹침', help: '내부 네트워크 화면에서 공유기 주소 대역을 바꿔야 합니다.' }
  }
  if (info.status === 'up' && info.ip) return { tone: 'ok', label: '인터넷에 정상 연결됨' }
  return { tone: 'warn', label: '인터넷에 연결하는 중', help: '잠시 기다려도 바뀌지 않으면 모뎀을 재시작해 보세요.' }
}

const typeOptions: { value: WanType; label: string }[] = [
  { value: 'dhcp', label: '자동 IP (DHCP)' },
  { value: 'pppoe', label: 'PPPoE' },
  { value: 'static', label: '고정 IP' },
]

function validate(d: WanConfig, lan: InterfaceInfo | undefined): Record<string, string> {
  const e: Record<string, string> = {}
  if (d.mac && !isValidMac(d.mac)) e.mac = 'MAC 주소 형식이 잘못되었습니다. 예: AA:BB:CC:DD:EE:FF'
  const mtuMax = d.type === 'pppoe' ? 1492 : 1500
  const mtu = d.type === 'pppoe' ? d.pppoe.mtu : d.type === 'static' ? d.static.mtu : d.dhcp.mtu
  if (!(mtu > 0 && mtu <= mtuMax)) e.mtu = `MTU 는 ${mtuMax} 이하의 숫자여야 합니다.`
  if (d.type === 'pppoe') {
    if (!d.pppoe.id.trim()) e.pppoeId = '통신사에서 받은 계정을 입력하세요.'
    if (!d.pppoe.password) e.pppoePw = '통신사에서 받은 암호를 입력하세요.'
  }
  if (d.type === 'static') {
    const ip = ipError(d.static.ip, '외부 IP 주소')
    const mask = ipError(d.static.mask, '서브넷 마스크')
    const gw = ipError(d.static.gateway, '기본 게이트웨이')
    if (ip) e.ip = ip
    if (mask) e.mask = mask
    if (gw) e.gateway = gw
    if (!ip && ['0.0.0.0', '255.255.255.255'].includes(d.static.ip)) e.ip = '이 주소는 외부 IP 로 쓸 수 없습니다.'
    if (!gw && ['0.0.0.0', '255.255.255.255'].includes(d.static.gateway)) e.gateway = '이 주소는 게이트웨이로 쓸 수 없습니다.'
    if (lan?.ip && lan.mask) {
      if (!e.ip && sameSubnet(d.static.ip, lan.ip, lan.mask)) e.ip = '내부 네트워크와 같은 대역의 주소는 쓸 수 없습니다.'
      if (!e.gateway && sameSubnet(d.static.gateway, lan.ip, lan.mask)) e.gateway = '게이트웨이가 내부 네트워크 대역 안에 있습니다.'
    }
  }
  return e
}

function MacField({
  value,
  orgMac,
  error,
  onChange,
}: {
  value: string
  orgMac: string | undefined
  error?: string
  onChange: (v: string) => void
}) {
  const [manual, setManual] = useState(value !== '')
  const on = manual || value !== ''
  return (
    <Field
      label={<Term k="macClone">WAN MAC 주소</Term>}
      inline
      error={error}
      hint={on ? '통신사에 등록된 기기 주소를 대신 쓸 때만 바꿉니다.' : `공유기 고유 주소(${orgMac ?? '—'})를 씁니다.`}
    >
      <div className="form-stack">
        <Segmented<'default' | 'manual'>
          label="WAN MAC 주소"
          value={on ? 'manual' : 'default'}
          onChange={(v) => {
            setManual(v === 'manual')
            onChange(v === 'default' ? '' : value || orgMac || '')
          }}
          options={[
            { value: 'default', label: '기본 주소' },
            { value: 'manual', label: '직접 입력' },
          ]}
        />
        {on && <TextInput className="mono" value={value} placeholder="00:00:00:00:00:00" onChange={(e) => onChange(e.target.value.trim())} aria-label="WAN MAC 주소" />}
      </div>
    </Field>
  )
}

export default function Wan() {
  const info = useRpc<WanInfo>('network/interface/wan1/info', undefined, { refetchInterval: 10_000 })
  const dns = useRpc<string[]>('network/dns/info', undefined, { refetchInterval: 30_000 })
  const lan = useRpc<InterfaceInfo>('network/interface/lan/info')

  const cfg = useConfig<WanConfig>('network/interface/wan1/config', {
    invalidate: ['network/interface/wan1/info', 'network/dns/info'],
    successMessage: '인터넷 연결 설정을 저장했습니다. 다시 연결되기까지 잠시 걸릴 수 있습니다.',
    toParams: (d) => {
      const errs = validate(d, lan.data)
      const first = Object.values(errs)[0]
      if (first) throw new Error(first)
      return { ...d, mac: d.mac ? normalizeMac(d.mac) : '' }
    },
  })

  const st = wanState(info.data)
  const suspended = info.data?.status === 'suspend'

  return (
    <Page
      title="인터넷 연결"
      description="통신사 모뎀과 공유기 사이의 연결 상태와 연결 방식을 다룹니다."
      actions={
        <Button size="s" onClick={() => info.refetch()} busy={info.isFetching && !info.isLoading}>
          <Icon name="refresh" />
          지금 갱신
        </Button>
      }
    >
      <Section
        title="연결 상태"
        actions={
          info.data &&
          (suspended ? (
            <ActionButton
              label="다시 연결"
              tone="primary"
              method="network/interface/wan1/resume"
              confirmTitle="인터넷에 다시 연결할까요?"
              confirmBody={<p>끊어 둔 인터넷 연결을 다시 시작합니다. 연결되기까지 몇 초 걸립니다.</p>}
              done="다시 연결을 요청했습니다."
              onDone={() => setTimeout(() => info.refetch(), 2500)}
            />
          ) : (
            <ActionButton
              label="연결 끊기"
              tone="danger"
              method="network/interface/wan1/suspend"
              confirmTitle="인터넷 연결을 끊을까요?"
              confirmBody={
                <>
                  <p>집 안의 모든 기기가 인터넷을 쓸 수 없게 됩니다.</p>
                  <p>
                    이 콘솔을 밖에서(Cloudflare Tunnel) 보고 있다면 지금 바로 접속이 끊기고, 집 안에서 공유기에 직접 들어가
                    "다시 연결"을 눌러야 합니다.
                  </p>
                </>
              }
              done="인터넷 연결을 끊었습니다."
              onDone={() => setTimeout(() => info.refetch(), 2500)}
            />
          ))
        }
      >
        {info.isLoading ? (
          <Skeleton rows={6} />
        ) : info.isError ? (
          <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
        ) : (
          info.data && (
            <>
              {st.help && st.tone !== 'ok' && (
                <Notice tone={st.tone === 'bad' ? 'bad' : 'warn'} title={st.label}>
                  {st.help}
                </Notice>
              )}
              <KeyValue
                items={[
                  { k: '상태', v: <Status tone={st.tone}>{st.label}</Status> },
                  { k: '연결 방식', v: typeOptions.find((o) => o.value === info.data!.type)?.label ?? info.data.type },
                  { k: <Term k="publicIp">외부 IP 주소</Term>, v: <span className="num">{info.data.ip || '—'}</span> },
                  { k: <Term k="subnet" />, v: <span className="num">{info.data.mask || '—'}</span> },
                  { k: <Term k="gateway">기본 게이트웨이</Term>, v: <span className="num">{info.data.gateway || '—'}</span> },
                  {
                    k: <Term k="dns" />,
                    v: dns.data?.length ? <span className="num">{dns.data.join(', ')}</span> : '—',
                  },
                  {
                    k: '연결 유지 시간',
                    v: info.data.status === 'up' ? <span className="num">{formatDuration(info.data.connected_period, 3)}</span> : '—',
                  },
                  { k: <><Term k="wan" /> 포트 링크</>, v: <Status tone={info.data.link ? 'ok' : 'bad'}>{info.data.link ? '연결됨' : '케이블 없음'}</Status> },
                  {
                    k: <Term k="mac">WAN MAC 주소</Term>,
                    v: (
                      <span className="mono">
                        {info.data.mac}
                        {info.data.org_mac && info.data.org_mac !== info.data.mac && (
                          <span className="cell-sub">원래 주소 {info.data.org_mac}</span>
                        )}
                      </span>
                    ),
                  },
                  { k: <Term k="mtu" />, v: <span className="num">{info.data.mtu}</span> },
                ]}
              />
            </>
          )
        )}
      </Section>

      <Section title="연결 방식" description="통신사가 알려준 방식대로 고릅니다. 대부분의 가정용 인터넷은 자동 IP 입니다.">
        <ConfigForm
          cfg={cfg}
          confirm={(d, o) => (
            <>
              <p>
                저장하면 공유기가 인터넷에 다시 연결하면서 <strong>집 안 모든 기기의 인터넷이 잠시 끊깁니다.</strong>
              </p>
              <p>
                이 콘솔은 Cloudflare Tunnel 을 거쳐 들어오므로 접속도 함께 끊깁니다. 설정이 틀리면 밖에서는 다시 들어올 수 없고,
                집 안에서 공유기(192.168.0.1)에 직접 접속해 고쳐야 합니다.
              </p>
              {d.type !== o.type && (
                <p>
                  연결 방식: {typeOptions.find((t) => t.value === o.type)?.label ?? o.type} → {typeOptions.find((t) => t.value === d.type)?.label}
                </p>
              )}
              {d.type === 'static' && <p>고정 IP 방식은 DNS 를 직접 지정해야 합니다. 저장 뒤 DNS 화면에서 확인하세요.</p>}
            </>
          )}
        >
          {(d, c) => {
            const errs = validate(d, lan.data)
            const mtuPath = d.type === 'pppoe' ? 'pppoe.mtu' : d.type === 'static' ? 'static.mtu' : 'dhcp.mtu'
            const mtuVal = d.type === 'pppoe' ? d.pppoe.mtu : d.type === 'static' ? d.static.mtu : d.dhcp.mtu
            return (
              <>
                {d.type === 'CON_HUB' && (
                  <Notice tone="info" title="허브/AP 모드로 동작 중입니다">
                    공유기 기능 없이 상위 공유기의 내부망에 연결돼 있습니다. 아래에서 방식을 고르면 다시 공유기로 동작합니다.
                  </Notice>
                )}
                <Field label={<><Term k="wan" /> 연결 방식</>} inline>
                  <Segmented<WanType> label="연결 방식" value={d.type} onChange={(v) => c.set('type', v)} options={typeOptions} />
                </Field>

                {d.type === 'dhcp' && (
                  <>
                    <Field label={<><Term k="privateIp">사설 IP</Term> 할당 허용</>} inline hint="모뎀이나 상위 공유기가 사설 IP(192.168.x.x 등)를 줄 때도 받아 씁니다.">
                      <Switch checked={d.dhcp.allow_private} onChange={(v) => c.set('dhcp.allow_private', v)} label={d.dhcp.allow_private ? '허용' : '허용 안 함'} />
                    </Field>
                    <Field label="Vendor Class" inline hint="통신사가 요구할 때만 입력합니다. 보통 비워 둡니다.">
                      <TextInput value={d.dhcp.vendor_class} onChange={(e) => c.set('dhcp.vendor_class', e.target.value)} />
                    </Field>
                    <Field label="Client ID" inline hint="통신사가 요구할 때만 입력합니다. 보통 비워 둡니다.">
                      <div className="inet-row">
                        <Select
                          value={d.dhcp.client_id_type || 'string'}
                          onChange={(e) => c.set('dhcp.client_id_type', e.target.value)}
                          options={[
                            { value: 'string', label: '문자열' },
                            { value: 'mac', label: 'MAC 주소' },
                          ]}
                          aria-label="Client ID 형식"
                        />
                        <TextInput value={d.dhcp.client_id} onChange={(e) => c.set('dhcp.client_id', e.target.value)} aria-label="Client ID" />
                      </div>
                    </Field>
                  </>
                )}

                {d.type === 'pppoe' && (
                  <>
                    <Field label={<><Term k="pppoe" /> 사용자 계정</>} inline error={errs.pppoeId}>
                      <TextInput value={d.pppoe.id} autoComplete="off" onChange={(e) => c.set('pppoe.id', e.target.value)} />
                    </Field>
                    <Field label="사용자 암호" inline error={errs.pppoePw}>
                      <PasswordInput value={d.pppoe.password} autoComplete="new-password" onChange={(e) => c.set('pppoe.password', e.target.value)} />
                    </Field>
                    <Field label="연결 유지 확인(LCP)" inline hint="정해진 주기로 통신사 장비에 응답을 묻고, 정한 횟수만큼 응답이 없으면 다시 연결합니다.">
                      <div className="inet-row">
                        <TextInput
                          type="number"
                          min={1}
                          value={d.pppoe.lcp_period}
                          onChange={(e) => c.set('pppoe.lcp_period', toInt(e.target.value))}
                          suffix="초마다"
                          aria-label="LCP 주기"
                        />
                        <TextInput
                          type="number"
                          min={1}
                          value={d.pppoe.lcp_limit}
                          onChange={(e) => c.set('pppoe.lcp_limit', toInt(e.target.value))}
                          suffix="회"
                          aria-label="LCP 횟수"
                        />
                      </div>
                    </Field>
                  </>
                )}

                {d.type === 'static' && (
                  <>
                    <Field label={<Term k="staticIp">외부 IP 주소</Term>} inline error={errs.ip}>
                      <TextInput className="num" inputMode="decimal" value={d.static.ip} onChange={(e) => c.set('static.ip', e.target.value.trim())} />
                    </Field>
                    <Field label={<Term k="subnet" />} inline error={errs.mask}>
                      <TextInput className="num" inputMode="decimal" value={d.static.mask} onChange={(e) => c.set('static.mask', e.target.value.trim())} />
                    </Field>
                    <Field label={<Term k="gateway">기본 게이트웨이</Term>} inline error={errs.gateway}>
                      <TextInput className="num" inputMode="decimal" value={d.static.gateway} onChange={(e) => c.set('static.gateway', e.target.value.trim())} />
                    </Field>
                    <Notice tone="info" title={<><Term k="dns" /> 는 따로 지정해야 합니다</>}>
                      고정 IP 방식에서는 공유기가 DNS 를 자동으로 받지 못합니다. <Link to="/internet/dns">DNS 화면</Link>에서 통신사 DNS 를 입력하세요.
                    </Notice>
                  </>
                )}

                {d.type !== 'CON_HUB' && (
                  <Field label={<Term k="mtu" />} inline error={errs.mtu} hint={d.type === 'pppoe' ? '보통 1492 이하. 잘 모르면 바꾸지 않습니다.' : '보통 1500. 잘 모르면 바꾸지 않습니다.'}>
                    <TextInput className="num" type="number" min={1} value={mtuVal} onChange={(e) => c.set(mtuPath, toInt(e.target.value))} />
                  </Field>
                )}

                <MacField value={d.mac} orgMac={info.data?.org_mac} error={errs.mac} onChange={(v) => c.set('mac', v)} />
              </>
            )
          }}
        </ConfigForm>
      </Section>
    </Page>
  )
}
