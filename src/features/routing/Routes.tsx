import { useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, Page } from '../../components/patterns'
import { Empty, Field, Section, Select, Status, TextInput } from '../../components/ui'
import { isValidIPv4 } from '../../lib/format'
import './routing.css'
import { Term } from '../../components/Term'

interface StaticRoute {
  target: string
  gateway: string
  active?: boolean
}

interface RouteDraft {
  ip: string
  prefix: number
  gateway: string
}

const SHOW = 'route/static/show'

function prefixToMask(n: number): string {
  const bits = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0
  return [24, 16, 8, 0].map((s) => (bits >>> s) & 255).join('.')
}

function splitTarget(t: string): { ip: string; prefix: number } {
  const [ip, p] = (t ?? '').split('/')
  const n = Number(p)
  return { ip: ip ?? '', prefix: Number.isInteger(n) && n >= 1 && n <= 32 ? n : 24 }
}

const prefixOptions = Array.from({ length: 32 }, (_, i) => 32 - i).map((n) => ({
  value: n,
  label: `/${n} (${prefixToMask(n)})${n === 32 ? ' · 단일 호스트' : ''}`,
}))

function validate(d: RouteDraft): string | null {
  if (!d.ip) return '목적지 네트워크 주소를 입력하세요.'
  if (!isValidIPv4(d.ip)) return '목적지 주소를 10.0.0.0 같은 형식으로 입력하세요.'
  if (!isValidIPv4(d.gateway)) return '게이트웨이 주소를 192.168.0.2 같은 형식으로 입력하세요.'
  return null
}

export default function Routes() {
  const qc = useQueryClient()
  const list = useRpc<StaticRoute[]>(SHOW)
  const max = useRpc<number>('route/static/max')
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', SHOW] })

  return (
    <Page
      title="정적 경로"
      description={<>특정 네트워크로 가는 패킷을 정한 <Term k="gateway">게이트웨이</Term>로 보냅니다(<Term k="staticRoute">정적 경로</Term>). 집 안에 다른 공유기·VPN 장비가 있어 따로 가는 길이 필요할 때 씁니다.</>}
    >
      <Section flush>
        <CrudList<StaticRoute, RouteDraft>
          rows={list.data}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          rowKey={(r) => r.target}
          itemLabel={(r) => `${r.target} → ${r.gateway}`}
          max={max.data}
          addLabel="경로 추가"
          columns={[
            {
              key: 'target',
              header: '목적지 네트워크',
              sort: (r) => r.target,
              render: (r) => <span className="cell-main num">{splitTarget(r.target).ip}</span>,
            },
            {
              key: 'mask',
              header: '서브넷 마스크',
              render: (r) => {
                const p = splitTarget(r.target).prefix
                return (
                  <span className="num">
                    {prefixToMask(p)} <span className="rt-dim">/{p}</span>
                  </span>
                )
              },
            },
            { key: 'gw', header: '게이트웨이', sort: (r) => r.gateway, render: (r) => <span className="num">{r.gateway}</span> },
            {
              key: 'state',
              header: '상태',
              width: '120px',
              render: (r) =>
                r.active === false ? <Status tone="warn">비활성</Status> : <Status tone="ok">활성</Status>,
            },
          ]}
          newDraft={() => ({ ip: '', prefix: 24, gateway: '' })}
          toDraft={(r) => ({ ...splitTarget(r.target), gateway: r.gateway ?? '' })}
          validate={validate}
          renderForm={(d, set) => (
            <>
              <Field label="목적지 네트워크" htmlFor="rt-ip" hint="이 대역으로 가는 패킷이 아래 게이트웨이로 갑니다.">
                <TextInput
                  id="rt-ip"
                  className="num"
                  value={d.ip}
                  placeholder="10.0.0.0"
                  onChange={(e) => set('ip', e.target.value.trim())}
                  autoFocus
                />
              </Field>
              <Field label={<Term k="subnet">서브넷 마스크</Term>}>
                <Select
                  value={d.prefix}
                  onChange={(e) => set('prefix', Number(e.target.value))}
                  options={prefixOptions}
                />
              </Field>
              <Field label="게이트웨이" htmlFor="rt-gw" hint="패킷을 넘겨받을 장비의 주소입니다. 보통 공유기 LAN 대역 안의 주소입니다.">
                <TextInput
                  id="rt-gw"
                  className="num"
                  value={d.gateway}
                  placeholder="192.168.0.2"
                  onChange={(e) => set('gateway', e.target.value.trim())}
                />
              </Field>
            </>
          )}
          onCreate={async (d) => {
            await rpc('route/static/add', { target: `${d.ip}/${d.prefix}`, gateway: d.gateway })
            await refresh()
          }}
          onUpdate={async (d, orig) => {
            await rpc('route/static/set', { current: orig.target, target: `${d.ip}/${d.prefix}`, gateway: d.gateway })
            await refresh()
          }}
          onDelete={async (rows) => {
            await rpc(
              'route/static/del',
              rows.map((r) => r.target),
            )
            await refresh()
          }}
          empty={<Empty title="등록된 정적 경로가 없습니다.">경로 추가를 누르면 특정 네트워크로 가는 길을 따로 정할 수 있습니다.</Empty>}
        />
      </Section>
    </Page>
  )
}
