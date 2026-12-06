import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { Field, Notice, Section, Segmented, TextInput } from '../../components/ui'
import { useRpc } from '../../api/hooks'
import { isValidIPv4, isValidMac, normalizeMac } from '../../lib/format'
import { Term } from '../../components/Term'
import './nat-dmz.css'
import { CONSOLE_HOST } from '../../lib/console'

type DmzMode = 'off' | 'dmz' | 'twinip'

interface DmzConfig {
  mode: DmzMode
  ip?: string
  mac?: string
  lease?: number
}

interface Lease {
  mac: string
  ip: string
  desc?: string
}

const modeOptions: { value: DmzMode; label: string }[] = [
  { value: 'off', label: '사용 안 함' },
  { value: 'dmz', label: 'DMZ' },
  { value: 'twinip', label: 'Twin IP' },
]

function errors(d: DmzConfig): { ip?: string; mac?: string; lease?: string } {
  if (d.mode === 'dmz') {
    if (!d.ip) return { ip: '내부 IP 주소를 입력하세요.' }
    if (!isValidIPv4(d.ip)) return { ip: 'IP 주소 형식이 잘못되었습니다. 예: 192.168.0.20' }
  }
  if (d.mode === 'twinip') {
    if (!d.mac) return { mac: 'MAC 주소를 입력하세요.' }
    if (!isValidMac(d.mac)) return { mac: 'MAC 주소 형식이 잘못되었습니다. 예: AA:BB:CC:DD:EE:FF' }
    if (!(Number(d.lease) >= 60)) return { lease: 'IP 갱신 시간은 60초 이상이어야 합니다.' }
  }
  return {}
}

export default function Dmz() {
  const leases = useRpc<Lease[]>('dhcpd/lease/show', 'lan')
  const cfg = useConfig<DmzConfig>('dmz/config', {
    successMessage: 'DMZ · Twin IP 설정을 저장했습니다.',
    toParams: (d) => {
      const e = errors(d)
      const first = e.ip ?? e.mac ?? e.lease
      if (first) throw new Error(first)
      return {
        mode: d.mode,
        ip: d.ip ?? '',
        mac: d.mac ? normalizeMac(d.mac) : '',
        lease: d.lease ?? 60,
      }
    },
  })

  const nameOf = (l: Lease) => (l.desc ? `${l.desc} · ` : '')

  return (
    <Page title="DMZ · Twin IP" description="외부에서 들어오는 연결을 집 안 기기 하나로 모두 전달합니다. 게임기·서버처럼 포트를 일일이 열기 어려울 때만 씁니다.">
      <Section>
        <ConfigForm
          cfg={cfg}
          confirm={(d) => {
            if (d.mode === 'dmz')
              return (
                <>
                  <p>
                    <strong className="num">{d.ip}</strong> 기기의 모든 포트가 인터넷에 열립니다(포트포워드에 등록한 포트는 제외). 이 기기는 외부 공격에
                    그대로 노출됩니다.
                  </p>
                  <p>방화벽이 켜져 있고 최신 업데이트가 된 기기인지 확인하세요.</p>
                </>
              )
            if (d.mode === 'twinip')
              return (
                <>
                  <p>
                    <strong className="mono">{d.mac}</strong> 기기가 공유기의 공인 IP 를 받아 인터넷에 직접 노출됩니다.
                  </p>
                  <p>
                    이 기기는 내부망 주소를 쓰지 않게 됩니다. 이 콘솔이 거치는 {CONSOLE_HOST}를 고르면 <strong>콘솔 접속이 끊깁니다.</strong>
                  </p>
                </>
              )
            return null
          }}
        >
          {(d, c) => {
            const e = errors(d)
            return (
              <>
                <Field label={<><Term k="dmz" /> · <Term k="twinIp" /> 방식</>} inline>
                  <Segmented<DmzMode>
                    label="방식"
                    value={d.mode}
                    onChange={(v) => {
                      c.set('mode', v)
                      if (v === 'twinip' && d.lease == null) c.set('lease', 60)
                    }}
                    options={modeOptions}
                  />
                </Field>
                {d.mode === 'off' && <Notice tone="info">DMZ 와 Twin IP 를 모두 쓰지 않습니다. 필요한 포트만 포트포워드로 여는 것이 안전합니다.</Notice>}
                {d.mode === 'dmz' && (
                  <Field label={<Term k="privateIp">내부 IP 주소</Term>} inline error={e.ip} hint={<>지정한 기기로 모든 <Term k="port" />를 엽니다. 이 기기는 DHCP <Term k="reservation" />으로 주소를 고정해 두세요.</>}>
                    <TextInput
                      className="num"
                      inputMode="decimal"
                      list="dmz-ip-list"
                      value={d.ip ?? ''}
                      onChange={(ev) => c.set('ip', ev.target.value.trim())}
                    />
                    <datalist id="dmz-ip-list">
                      {(leases.data ?? []).map((l) => (
                        <option key={l.mac} value={l.ip}>
                          {nameOf(l) + l.mac}
                        </option>
                      ))}
                    </datalist>
                  </Field>
                )}
                {d.mode === 'twinip' && (
                  <>
                    <Field label={<Term k="mac" />} inline error={e.mac} hint={<>지정한 기기가 공유기의 <Term k="publicIp">공인 IP</Term> 를 받습니다.</>}>
                      <TextInput
                        className="mono"
                        list="twin-mac-list"
                        placeholder="00:00:00:00:00:00"
                        value={d.mac ?? ''}
                        onChange={(ev) => c.set('mac', ev.target.value.trim())}
                      />
                      <datalist id="twin-mac-list">
                        {(leases.data ?? []).map((l) => (
                          <option key={l.mac} value={l.mac}>
                            {nameOf(l) + l.ip}
                          </option>
                        ))}
                      </datalist>
                    </Field>
                    <Field label="IP 갱신 시간" inline error={e.lease} hint="기기가 공인 IP 를 다시 확인하는 주기입니다. 60초 이상.">
                      <TextInput
                        className="num"
                        type="number"
                        min={60}
                        value={d.lease ?? 60}
                        onChange={(ev) => c.set('lease', Math.trunc(Number(ev.target.value) || 0))}
                        suffix="초"
                      />
                    </Field>
                  </>
                )}
              </>
            )
          }}
        </ConfigForm>
      </Section>
    </Page>
  )
}
