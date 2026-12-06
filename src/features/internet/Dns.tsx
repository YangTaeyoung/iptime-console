import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { ErrorNotice, Field, KeyValue, Section, Skeleton, Switch, TextInput } from '../../components/ui'
import { useRpc } from '../../api/hooks'
import { ipError } from './shared'
import { Term } from '../../components/Term'
import './internet.css'

interface DnsConfig {
  manual: boolean
  update_dhcpd: boolean
  manual_ip: string[]
}

function errors(d: DnsConfig): { primary?: string; secondary?: string } {
  if (!d.manual) return {}
  return {
    primary: ipError(d.manual_ip[0], '기본 DNS 주소') ?? undefined,
    secondary: ipError(d.manual_ip[1], '보조 DNS 주소', false) ?? undefined,
  }
}

export default function Dns() {
  const info = useRpc<string[]>('network/dns/info', undefined, { refetchInterval: 30_000 })
  const cfg = useConfig<DnsConfig>('network/dns/config', {
    invalidate: ['network/dns/info', 'dhcpd/config/get'],
    successMessage: 'DNS 설정을 저장했습니다.',
    toParams: (d) => {
      const e = errors(d)
      const first = e.primary ?? e.secondary
      if (first) throw new Error(first)
      return {
        manual: d.manual,
        manual_ip: d.manual_ip.map((s) => (s ?? '').trim()).filter(Boolean),
        update_dhcpd: d.update_dhcpd,
      }
    },
  })

  return (
    <Page title="DNS" description="인터넷 주소(도메인)를 IP 로 바꿔 주는 서버입니다. 보통은 통신사가 주는 값을 그대로 씁니다.">
      <Section title={<>지금 쓰는 <Term k="dns" /></>}>
        {info.isLoading ? (
          <Skeleton rows={2} />
        ) : info.isError ? (
          <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
        ) : (
          <KeyValue
            items={
              info.data?.length
                ? info.data.map((ip, i) => ({ k: i === 0 ? '기본 DNS' : i === 1 ? '보조 DNS' : `DNS ${i + 1}`, v: <span className="num">{ip}</span> }))
                : [{ k: 'DNS', v: '받은 DNS 가 없습니다. 인터넷 연결 상태를 확인하세요.' }]
            }
          />
        )}
      </Section>

      <Section title="DNS 지정">
        <ConfigForm
          cfg={cfg}
          confirm={(d, o) =>
            d.manual && (!o.manual || d.manual_ip.join() !== o.manual_ip.join()) ? (
              <>
                <p>
                  DNS 주소가 틀리면 사이트 이름을 찾지 못해 <strong>모든 기기에서 인터넷이 안 되는 것처럼 보입니다.</strong>
                </p>
                <p>이 콘솔도 밖에서 접속할 때 영향을 받을 수 있습니다. 입력한 주소가 맞는지 한 번 더 확인하세요.</p>
              </>
            ) : null
          }
        >
          {(d, c) => {
            const e = errors(d)
            return (
              <>
                <Field label={<><Term k="dns" /> 직접 지정</>} inline hint={d.manual ? '아래 주소를 씁니다.' : '통신사가 알려준 DNS 를 자동으로 씁니다.'}>
                  <Switch checked={d.manual} onChange={(v) => c.set('manual', v)} label={d.manual ? '직접 지정' : '자동'} />
                </Field>
                <div className="inet-sub">
                  <Field label="기본 DNS 주소" inline error={e.primary}>
                    <TextInput
                      className="num"
                      inputMode="decimal"
                      placeholder="예: 1.1.1.1"
                      value={d.manual_ip[0] ?? ''}
                      disabled={!d.manual}
                      onChange={(ev) => c.set(['manual_ip', 0], ev.target.value.trim())}
                    />
                  </Field>
                  <Field label="보조 DNS 주소" inline error={e.secondary} hint="비워 둘 수 있습니다.">
                    <TextInput
                      className="num"
                      inputMode="decimal"
                      placeholder="예: 8.8.8.8"
                      value={d.manual_ip[1] ?? ''}
                      disabled={!d.manual}
                      onChange={(ev) => c.set(['manual_ip', 1], ev.target.value.trim())}
                    />
                  </Field>
                </div>
                <Field
                  label={<><Term k="dhcp" /> 서버에도 반영</>}
                  inline
                  hint="켜 두면 DHCP 서버가 기기에 알려 주는 DNS 도 이 설정을 따라갑니다."
                >
                  <Switch checked={d.update_dhcpd} onChange={(v) => c.set('update_dhcpd', v)} label={d.update_dhcpd ? '반영' : '반영 안 함'} />
                </Field>
              </>
            )
          }}
        </ConfigForm>
      </Section>
    </Page>
  )
}
