import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { Button, Field, Section, Select, Switch, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { diffTop } from '../../lib/obj'
import './security.css'
import { Term } from '../../components/Term'

interface DosConfig {
  csrf: { run: boolean; whitelist: string[] }
  arp_virus: { run: boolean; pps: number }
  syn_flood: boolean
  smurf: boolean
  ip_source_routing: boolean
  ip_spoofing: boolean
  inbound_ping: boolean
  outbound_ping: boolean
}

type Flag = 'syn_flood' | 'smurf' | 'ip_source_routing' | 'ip_spoofing' | 'inbound_ping' | 'outbound_ping'

const flags: { key: Flag; label: string; hint: string }[] = [
  { key: 'syn_flood', label: 'SYN Flood 방어', hint: '연결 요청을 한꺼번에 쏟아붓는 공격을 막습니다.' },
  { key: 'smurf', label: 'Smurf 방어', hint: '브로드캐스트 ping 으로 내부망을 마비시키는 공격을 막습니다.' },
  { key: 'ip_source_routing', label: 'IP 소스 라우팅 차단', hint: '보내는 쪽이 경로를 지정한 패킷을 버립니다.' },
  { key: 'ip_spoofing', label: 'IP 위조 차단', hint: '출발 주소를 속인 패킷을 버립니다.' },
  { key: 'inbound_ping', label: '인터넷에서 오는 ping 차단', hint: '켜면 외부에서 공유기에 ping 을 보내도 응답하지 않습니다.' },
  { key: 'outbound_ping', label: '인터넷으로 나가는 ping 차단', hint: '켜면 집 안 기기에서 외부로 ping 을 보낼 수 없습니다.' },
]

const ppsOptions = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: `초당 ${n}개` }))

export default function Dos() {
  const cfg = useConfig<DosConfig>('dos/config', {
    toParams: (d, o) => {
      const out = diffTop(o, d)
      if (out.csrf) out.csrf = { ...out.csrf, whitelist: out.csrf.whitelist.filter(Boolean) }
      return out
    },
    successMessage: '공격 방어 설정을 저장했습니다.',
  })

  return (
    <Page title="공격 방어" description={<>외부 공격(<Term k="dos">DoS</Term>)과 내부 감염 기기로부터 공유기와 집 안 네트워크를 지키는 기능입니다. 특별한 이유가 없으면 기본값을 그대로 두세요.</>}>
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) =>
          d.csrf.run !== o.csrf.run || JSON.stringify(d.csrf.whitelist) !== JSON.stringify(o.csrf.whitelist) ? (
            <p>
              악성 스크립트 접근 방지(CSRF) 설정을 바꿉니다. 이 콘솔은 공유기와 다른 주소를 거쳐 들어오므로, 설정에 따라 저장 요청이 거부되어
              콘솔에서 설정을 바꾸지 못하게 될 수 있습니다. 그럴 때는 집 안에서 192.168.0.1 로 직접 접속해 되돌리세요.
            </p>
          ) : null
        }
      >
        {(d) => (
          <>
            <Section title="관리 화면 보호">
              <Field
                label={<>악성 스크립트 접근 방지 (<Term k="csrf">CSRF</Term>)</>}
                inline
                hint="다른 사이트가 몰래 공유기 설정을 바꾸는 요청을 막습니다. 끄면 인터넷 끊김 시 설정 화면 자동 연결이 동작합니다."
              >
                <Switch checked={d.csrf.run} onChange={(v) => cfg.set('csrf.run', v)} label={d.csrf.run ? '사용' : '사용 안 함'} />
              </Field>
              <div className={d.csrf.run ? undefined : 'sc-muted'} aria-disabled={!d.csrf.run}>
                <Field label="접근 허용 호스트" inline hint="http:// 없이 호스트 이름만 넣습니다. 예: white1.ipdisk.co.kr (최대 3개)">
                  <div className="form-stack">
                    {d.csrf.whitelist.map((h, i) => (
                      <div key={i} className="sc-pair">
                        <TextInput
                          aria-label={`허용 호스트 ${i + 1}`}
                          value={h}
                          disabled={!d.csrf.run}
                          onChange={(e) => cfg.set(['csrf', 'whitelist', i], e.target.value.trim())}
                        />
                        <Button
                          type="button"
                          tone="ghost"
                          size="s"
                          disabled={!d.csrf.run}
                          onClick={() => cfg.set(['csrf', 'whitelist'], d.csrf.whitelist.filter((_, j) => j !== i))}
                        >
                          <Icon name="trash" />
                          지우기
                        </Button>
                      </div>
                    ))}
                    {d.csrf.whitelist.length < 3 && (
                      <div>
                        <Button
                          type="button"
                          size="s"
                          disabled={!d.csrf.run}
                          onClick={() => cfg.set(['csrf', 'whitelist'], [...d.csrf.whitelist, ''])}
                        >
                          <Icon name="plus" />
                          호스트 추가
                        </Button>
                      </div>
                    )}
                  </div>
                </Field>
              </div>
            </Section>

            <Section title={<><Term k="arp">ARP</Term> 바이러스 방어</>} description="ARP 를 속여 집 안 통신을 가로채는 공격(ARP 스푸핑)을 막습니다. 공유기가 자기 주소를 주기적으로 알립니다.">
              <Field label="ARP 바이러스 방어" inline>
                <Switch checked={d.arp_virus.run} onChange={(v) => cfg.set('arp_virus.run', v)} label={d.arp_virus.run ? '사용' : '사용 안 함'} />
              </Field>
              <Field label="알림 빈도" inline hint="초당 보내는 ARP 수입니다. 1~5 사이에서 고릅니다.">
                <Select
                  value={d.arp_virus.pps}
                  disabled={!d.arp_virus.run}
                  onChange={(e) => cfg.set('arp_virus.pps', Number(e.target.value))}
                  options={ppsOptions}
                />
              </Field>
            </Section>

            <Section title="기타 보안">
              {flags.map((f) => (
                <Field key={f.key} label={f.label} inline hint={f.hint}>
                  <Switch checked={d[f.key]} onChange={(v) => cfg.set(f.key, v)} label={d[f.key] ? '사용' : '사용 안 함'} />
                </Field>
              ))}
            </Section>
          </>
        )}
      </ConfigForm>
    </Page>
  )
}
