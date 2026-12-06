import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { ErrorNotice, Field, KeyValue, Notice, Section, Select, Skeleton, Status, TextInput } from '../../components/ui'
import { toast } from '../../components/toast'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import type { InterfaceInfo } from '../../api/types'
import { isValidIPv4 } from '../../lib/format'
import type { WanConfig } from './Wan'
import { defaultDhcpRange, ipToInt, isValidMask, maskBits, sameSubnet, subnetOptions } from './shared'
import { dhcpSetParams, type DhcpConfig } from './dhcpParams'
import { Term } from '../../components/Term'
import './internet.css'
import { CONSOLE_HOST } from '../../lib/console'

type LanConfig = Omit<WanConfig, 'type'> & { type: string }

function validate(d: LanConfig, wan: InterfaceInfo | undefined): { ip?: string; mask?: string } {
  const e: { ip?: string; mask?: string } = {}
  const { ip, mask } = d.static
  if (!isValidIPv4(ip)) e.ip = '공유기 주소 형식이 잘못되었습니다. 예: 192.168.0.1'
  if (!isValidMask(mask)) e.mask = '서브넷 마스크를 목록에서 고르세요.'
  if (!e.ip && !e.mask) {
    const m = ipToInt(mask)
    const n = ipToInt(ip)
    if (((n & m) >>> 0) === n) e.ip = '네트워크 주소(대역의 첫 주소)는 공유기 주소로 쓸 수 없습니다.'
    else if (((n | ~m) >>> 0) === n) e.ip = '브로드캐스트 주소(대역의 끝 주소)는 공유기 주소로 쓸 수 없습니다.'
    else if (wan?.ip && sameSubnet(ip, wan.ip, mask)) e.ip = '외부(WAN) 주소와 같은 대역입니다. 다른 대역을 고르세요.'
  }
  return e
}

export default function Lan() {
  const qc = useQueryClient()
  const info = useRpc<InterfaceInfo & { org_mac?: string; phy_ifname?: string }>('network/interface/lan/info')
  const wan = useRpc<InterfaceInfo>('network/interface/wan1/info')
  const base = useConfig<LanConfig>('network/interface/lan/config')
  const [saving, setSaving] = useState(false)
  const [rebooting, setRebooting] = useState<string | null>(null)

  const save = async () => {
    const d = base.draft
    const o = base.original
    if (!d || !o) return
    const errs = validate(d, wan.data)
    const first = errs.ip ?? errs.mask
    if (first) {
      toast(first, 'bad')
      return
    }
    setSaving(true)
    try {
      const ipChanged = d.static.ip !== o.static.ip
      const maskChanged = d.static.mask !== o.static.mask
      const dhcp = ipChanged || maskChanged ? await rpc<DhcpConfig>('dhcpd/config/get', 'lan') : null
      await rpc('network/interface/lan/config', {
        commit: false,
        enable: true,
        mac: d.mac,
        type: 'static',
        static: { ip: d.static.ip, mask: d.static.mask, gateway: d.static.gateway ?? '', mtu: d.static.mtu },
      })
      if (dhcp) {
        let changed = false
        const next = { ...dhcp }
        if (!next.manual_mask && maskChanged && next.mask !== d.static.mask) {
          next.mask = d.static.mask
          changed = true
        }
        if (!next.manual_gateway && ipChanged && next.gateway !== d.static.ip) {
          next.gateway = d.static.ip
          changed = true
        }
        if (changed) {
          if (!next.manual_range) {
            const r = defaultDhcpRange(d.static.ip, d.static.mask)
            next.min_ip = r.min
            next.max_ip = r.max
          }
          await rpc('dhcpd/config/set', dhcpSetParams(next, true))
        }
      }
      await rpc('reboot/now')
      setRebooting(d.static.ip)
      qc.cancelQueries()
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setSaving(false)
    }
  }

  const cfg = { ...base, save, saving }

  if (rebooting) {
    return (
      <Page title="내부 네트워크">
        <Notice tone="warn" title="공유기가 재시작하고 있습니다">
          <p>
            새 공유기 주소는 <strong className="num">{rebooting}</strong> 입니다. 1~2분 뒤 기기들이 새 주소를 받습니다.
          </p>
          <p>
            이 콘솔은 {CONSOLE_HOST}가 192.168.0.1 로 공유기에 접속하는 구조라, 주소를 바꿨다면 {CONSOLE_HOST}의 프록시 대상 주소를 새 주소로 고친 뒤에야
            다시 쓸 수 있습니다.
          </p>
        </Notice>
      </Page>
    )
  }

  const bits = info.data?.mask && isValidMask(info.data.mask) ? maskBits(info.data.mask) : null

  return (
    <Page title="내부 네트워크" description={<>집 안 기기들이 쓰는 주소 대역(<Term k="lan" />)과 공유기 자신의 주소입니다.</>}>
      <Section title="현재 상태">
        {info.isLoading ? (
          <Skeleton rows={4} />
        ) : info.isError ? (
          <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
        ) : (
          info.data && (
            <KeyValue
              items={[
                { k: '상태', v: <Status tone={info.data.status === 'up' ? 'ok' : 'bad'}>{info.data.status === 'up' ? '동작 중' : '꺼짐'}</Status> },
                { k: <Term k="privateIp">공유기 주소</Term>, v: <span className="num">{info.data.ip}</span> },
                {
                  k: <Term k="subnet" />,
                  v: (
                    <span className="num">
                      {info.data.mask}
                      {bits != null && <span className="cell-sub">/{bits} · 기기 {(2 ** (32 - bits) - 2).toLocaleString('ko-KR')}대까지</span>}
                    </span>
                  ),
                },
                { k: <Term k="mac" />, v: <span className="mono">{info.data.mac}</span> },
              ]}
            />
          )
        )}
      </Section>

      <Section title="주소 설정" description="바꾸면 공유기가 재시작하고, 모든 기기가 새 주소를 다시 받습니다.">
        <ConfigForm
          cfg={cfg}
          saveLabel="저장하고 재시작"
          confirm={(d, o) => (
            <>
              <p>
                <strong>공유기가 바로 재시작합니다.</strong> 1~2분 동안 집 안 모든 기기의 인터넷과 무선이 끊깁니다.
              </p>
              <p>
                공유기 주소: <span className="num">{o.static.ip}</span> → <span className="num">{d.static.ip}</span>
                <br />
                서브넷 마스크: <span className="num">{o.static.mask}</span> → <span className="num">{d.static.mask}</span>
              </p>
              <p>
                이 콘솔은 {CONSOLE_HOST} → 공유기(192.168.0.1) 경로로 접속합니다. 대역을 바꾸면 {CONSOLE_HOST}의
                주소와 프록시 대상이 모두 맞지 않게 되어 <strong>콘솔에 다시 들어올 수 없습니다.</strong> {CONSOLE_HOST}의 설정을 직접 고칠 수 있을
                때만 진행하세요.
              </p>
              <p>DHCP 대여 범위가 자동으로 설정되어 있으면 새 대역에 맞게 함께 바뀝니다. 고정 할당 목록의 주소는 바뀌지 않으니 새 대역에 맞게 다시 등록해야 합니다.</p>
            </>
          )}
        >
          {(d, c) => {
            const errs = validate(d, wan.data)
            const masks = subnetOptions.some((o) => o.value === d.static.mask)
              ? subnetOptions
              : [{ value: d.static.mask, label: d.static.mask }, ...subnetOptions]
            return (
              <>
                <Notice tone="warn" title="이 콘솔 접속이 끊길 수 있는 설정입니다">
                  공유기 주소나 대역을 바꾸면 이 콘솔({CONSOLE_HOST} 경유)과 모든 기기의 주소가 바뀝니다.
                </Notice>
                <Field label={<Term k="privateIp">공유기 주소</Term>} inline error={errs.ip} hint={<>내부망에서 공유기에 접속하는 주소이자 기기들의 <Term k="gateway" />입니다.</>}>
                  <TextInput className="num" inputMode="decimal" value={d.static.ip} onChange={(e) => c.set('static.ip', e.target.value.trim())} />
                </Field>
                <Field label={<Term k="subnet" />} inline error={errs.mask} hint="대역 크기입니다. 기기가 250대 이하면 255.255.255.0 이면 충분합니다.">
                  <Select value={d.static.mask} options={masks} onChange={(e) => c.set('static.mask', e.target.value)} />
                </Field>
              </>
            )
          }}
        </ConfigForm>
      </Section>
    </Page>
  )
}
