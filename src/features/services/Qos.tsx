import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, useConfig, type Column } from '../../components/patterns'
import { Empty, Field, Notice, Section, Segmented, Switch, Tag, TextInput } from '../../components/ui'
import { isValidIPv4 } from '../../lib/format'
import { StationPicker, formatMbps, intOrNull, stationTitle, toMbps, useStations } from './shared'
import { Term } from '../../components/Term'
import './services.css'

interface QosConfig {
  mode: boolean
  smart: boolean
  up: string
  down: string
  reboot?: boolean
}

type Property = 'limit maximum' | 'guarantee minimum'

interface QosRule {
  id: number
  priority?: number
  property: Property
  up?: string
  down?: string
  sip?: string
  eip?: string
  bpi?: boolean
  protocol?: string
  sport?: number
  eport?: number
}

interface RuleDraft {
  id?: number
  ip: string
  property: Property
  down: string
  up: string
}

interface DiffServ {
  run: boolean
  min: number
}

const propertyLabel: Record<Property, string> = {
  'limit maximum': '최대 속도 제한',
  'guarantee minimum': '최소 속도 보장',
}

const protoLabel: Record<string, string> = { tcp: 'TCP', udp: 'UDP', tcpudp: 'TCP/UDP' }

const REBOOT_TEXT = '이 공유기는 QoS 설정을 바꾸면 다시 시작됩니다. 1~2분 동안 인터넷과 이 콘솔 접속이 끊깁니다.'

function targetText(r: QosRule): string {
  if (r.sip === 'twinip') return 'Twin IP'
  if (!r.sip && !r.eip) return '모든 IP 주소'
  if (r.sip && r.eip) return `${r.sip} ~ ${r.eip}`
  return r.sip ?? '—'
}

function isSimpleRule(r: QosRule): boolean {
  return !!r.sip && r.sip !== 'twinip' && !r.eip
}

function mbpsField(value: string, onChange: (v: string) => void, label: string) {
  return (
    <TextInput
      inputMode="numeric"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
      suffix="Mbps"
    />
  )
}

function QosModeSection() {
  const cfg = useConfig<QosConfig>('qos/config', {
    toParams: (d) =>
      d.mode ? { mode: true, smart: d.smart, up: `${toMbps(d.up)}Mbps`, down: `${toMbps(d.down)}Mbps` } : { mode: false },
    invalidate: ['qos/rule/show'],
  })
  return (
    <Section title={<Term k="qos">QoS 동작</Term>} description="인터넷 회선 속도를 알려 주면 그 안에서 기기별 속도를 나눕니다.">
      <ConfigForm cfg={cfg} confirm={(_, o) => (o.reboot ? REBOOT_TEXT : null)}>
        {(d, c) => (
          <>
            <Field label="QoS 사용" inline>
              <Switch checked={d.mode} onChange={(v) => c.set('mode', v)} label={d.mode ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.mode ? '' : 'svc-dim'}>
              <Field label="인터넷 다운로드 속도" inline hint="가입한 회선 속도를 넣으세요.">
                {mbpsField(String(toMbps(d.down) || ''), (v) => c.set('down', `${v || 0}Mbps`), '다운로드 속도')}
              </Field>
              <Field label="인터넷 업로드 속도" inline>
                {mbpsField(String(toMbps(d.up) || ''), (v) => c.set('up', `${v || 0}Mbps`), '업로드 속도')}
              </Field>
              <Field label="스마트 QoS" inline hint="규칙이 없는 기기끼리도 남은 대역폭을 고르게 나눕니다.">
                <Switch checked={d.smart} onChange={(v) => c.set('smart', v)} label={d.smart ? '켜짐' : '꺼짐'} />
              </Field>
            </div>
            {d.reboot && <Notice tone="warn" title="저장하면 공유기가 다시 시작됩니다">{REBOOT_TEXT}</Notice>}
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

function RulesSection({ config }: { config?: QosConfig }) {
  const qc = useQueryClient()
  const rules = useRpc<QosRule[]>('qos/rule/show')
  const stations = useStations()
  const byIp = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of stations.data ?? []) if (s.info.ip) m.set(s.info.ip, stationTitle(s) || s.mac)
    return m
  }, [stations.data])

  const enabled = !!config?.mode
  const lineSet = !!config && toMbps(config.up) > 0 && toMbps(config.down) > 0
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', 'qos/rule/show'] })

  const columns: Column<QosRule>[] = [
    {
      key: 'target',
      header: '대상',
      sort: (r) => r.sip ?? '',
      render: (r) => (
        <div>
          <span className="cell-main">{(r.sip && byIp.get(r.sip)) || targetText(r)}</span>
          {r.sip && byIp.get(r.sip) && <span className="cell-sub num">{targetText(r)}</span>}
        </div>
      ),
    },
    { key: 'prop', header: '방식', render: (r) => propertyLabel[r.property] ?? r.property },
    {
      key: 'down',
      header: '다운로드',
      align: 'right',
      sort: (r) => toMbps(r.down),
      render: (r) => <span className="num">{formatMbps(toMbps(r.down))}</span>,
    },
    {
      key: 'up',
      header: '업로드',
      align: 'right',
      sort: (r) => toMbps(r.up),
      render: (r) => <span className="num">{formatMbps(toMbps(r.up))}</span>,
    },
    {
      key: 'proto',
      header: '프로토콜 · 포트',
      render: (r) => {
        const proto = protoLabel[r.protocol ?? ''] ?? '전체'
        const port = r.sport ? (r.eport ? `${r.sport}~${r.eport}` : String(r.sport)) : '모든 포트'
        return (
          <span className="cell-sub">
            {proto} · {port}
          </span>
        )
      },
    },
  ]

  const rebootNote = config?.reboot ? <Notice tone="warn" title="저장하면 공유기가 다시 시작됩니다">{REBOOT_TEXT}</Notice> : null

  return (
    <Section title="기기별 속도 규칙" description="특정 기기의 속도를 제한하거나 최소 속도를 보장합니다.">
      {!enabled && <Notice tone="info" title="QoS 가 꺼져 있습니다">위에서 QoS 를 켜고 회선 속도를 저장해야 규칙이 적용됩니다.</Notice>}
      <div className={enabled ? '' : 'svc-dim'}>
        <CrudList<QosRule, RuleDraft>
          rows={rules.data}
          loading={rules.isLoading}
          error={rules.error}
          onRetry={() => rules.refetch()}
          columns={columns}
          rowKey={(r) => String(r.id)}
          itemLabel={(r) => (r.sip && byIp.get(r.sip)) || targetText(r)}
          addLabel="규칙 추가"
          prefillParam="new"
          empty={<Empty title="등록한 규칙이 없습니다.">규칙 추가를 눌러 속도를 조절할 기기를 고르세요.</Empty>}
          newDraft={() => ({ ip: '', property: 'limit maximum', down: '', up: '' })}
          toDraft={(r) => ({
            id: r.id,
            ip: r.sip ?? '',
            property: r.property,
            down: String(toMbps(r.down) || ''),
            up: String(toMbps(r.up) || ''),
          })}
          validate={(d) => {
            if (!lineSet) return 'QoS 동작에서 인터넷 다운로드·업로드 속도를 먼저 저장하세요.'
            const o = d.id != null ? rules.data?.find((r) => r.id === d.id) : undefined
            if ((!o || isSimpleRule(o)) && !isValidIPv4(d.ip.trim())) return '대상 기기의 IP 주소를 입력하세요. 예: 192.168.0.20'
            const down = intOrNull(d.down || '0')
            const up = intOrNull(d.up || '0')
            if (down == null || up == null) return '속도는 숫자(Mbps)로 입력하세요.'
            if (!down && !up) return '다운로드나 업로드 중 하나는 입력하세요.'
            if (config && down > toMbps(config.down)) return `다운로드 속도를 ${toMbps(config.down)} Mbps 이하로 설정하세요.`
            if (config && up > toMbps(config.up)) return `업로드 속도를 ${toMbps(config.up)} Mbps 이하로 설정하세요.`
            return null
          }}
          renderForm={(d, set, mode) => {
            const original = mode === 'edit' ? rules.data?.find((r) => r.id === d.id) : undefined
            const locked = !!original && !isSimpleRule(original)
            return (
              <>
                {rebootNote}
                {locked ? (
                  <Field label="대상">
                    <p className="num">{original ? targetText(original) : d.ip}</p>
                  </Field>
                ) : (
                  <>
                    <Field label="접속 기기에서 고르기">
                      <StationPicker need="ip" onPick={(s) => set('ip', s.info.ip)} />
                    </Field>
                    <Field label={<Term k="ip">대상 IP 주소</Term>}>
                      <TextInput className="num" value={d.ip} onChange={(e) => set('ip', e.target.value.trim())} placeholder="192.168.0.20" />
                    </Field>
                  </>
                )}
                <Field label="방식">
                  <Segmented<Property>
                    label="방식"
                    value={d.property}
                    onChange={(v) => set('property', v)}
                    options={[
                      { value: 'limit maximum', label: '최대 속도 제한' },
                      { value: 'guarantee minimum', label: '최소 속도 보장' },
                    ]}
                  />
                </Field>
                <div className="form-row">
                  <Field label={<Term k="bps">다운로드</Term>} hint="비우면 제한 없음">
                    {mbpsField(d.down, (v) => set('down', v), '다운로드')}
                  </Field>
                  <Field label="업로드" hint="비우면 제한 없음">
                    {mbpsField(d.up, (v) => set('up', v), '업로드')}
                  </Field>
                </div>
              </>
            )
          }}
          onCreate={async (d) => {
            await rpc('qos/rule/set', {
              property: d.property,
              up: `${Number(d.up || 0)}Mbps`,
              down: `${Number(d.down || 0)}Mbps`,
              sip: d.ip.trim(),
            })
            refresh()
          }}
          onUpdate={async (d, o) => {
            const p: Record<string, unknown> = { id: o.id }
            if (o.priority && o.priority > 0) p.priority = o.priority
            p.property = d.property
            p.up = `${Number(d.up || 0)}Mbps`
            p.down = `${Number(d.down || 0)}Mbps`
            if (isSimpleRule(o)) p.sip = d.ip.trim()
            else if (o.sip) p.sip = o.sip
            if (o.eip) {
              p.eip = o.eip
              p.bpi = !!o.bpi
            }
            if (o.protocol && o.protocol !== 'all') p.protocol = o.protocol
            if (o.sport) {
              p.sport = o.sport
              if (o.eport) p.eport = o.eport
            }
            await rpc('qos/rule/set', p)
            refresh()
          }}
          onDelete={async (rows) => {
            await rpc(
              'qos/rule/del',
              rows.map((r) => r.id),
            )
            refresh()
          }}
        />
      </div>
      {rules.data?.some((r) => !isSimpleRule(r)) && (
        <p className="cell-sub">
          <Tag>참고</Tag> IP 범위·Twin IP·포트를 지정한 규칙은 여기서 속도와 방식만 바꿀 수 있습니다.
        </p>
      )}
    </Section>
  )
}

function DiffServSection() {
  const cfg = useConfig<DiffServ>('diffserv/config', {
    toParams: (d) => (d.run ? { run: true, min: d.min } : { run: false }),
  })
  return (
    <Section
      title={
        <>
          트래픽 차등화 (<Term k="diffserv">DiffServ</Term>)
        </>
      }
      description="DSCP 값이 높은 중요한 패킷(영상 통화·게임 등)을 먼저 보냅니다. 켜면 최대 NAT 속도가 1Gbps 로 제한됩니다."
    >
      <ConfigForm cfg={cfg}>
        {(d, c) => (
          <>
            <Field label="트래픽 차등화" inline>
              <Switch checked={d.run} onChange={(v) => c.set('run', v)} label={d.run ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.run ? '' : 'svc-dim'}>
              <Field label="최소 보장 대역폭" inline>
                {mbpsField(String(d.min ?? ''), (v) => c.set('min', Number(v || 0)), '최소 보장 대역폭')}
              </Field>
            </div>
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

export default function Qos() {
  const config = useRpc<QosConfig>('qos/config')
  const hasDiffserv = useRpc<boolean>('api/has', 'diffserv/config', { staleTime: Infinity, retry: false })
  return (
    <Page title="속도 제한 (QoS)" description="기기마다 인터넷 속도의 상한이나 최소 보장치를 정합니다.">
      <QosModeSection />
      <RulesSection config={config.data} />
      {hasDiffserv.data === true && <DiffServSection />}
    </Page>
  )
}
