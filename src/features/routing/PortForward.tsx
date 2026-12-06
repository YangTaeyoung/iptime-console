import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, useConfig, type Column } from '../../components/patterns'
import { Empty, Field, Section, Segmented, Status, Switch, Tag, TextInput } from '../../components/ui'
import { toast } from '../../components/toast'
import { isValidIPv4 } from '../../lib/format'
import { StationPicker, isPort, portRange, toNum } from './shared'
import './routing.css'
import { Term } from '../../components/Term'

type Protocol = 'tcp' | 'udp' | 'tcpudp' | 'gre'

interface PfRule {
  name: string
  active: boolean
  protocol: Protocol
  target: string
  priority?: number
  fixed?: boolean
  src?: { start?: number; end?: number }
  dst?: { start?: number; end?: number }
}

interface PfList {
  user: PfRule[]
  upnp: PfRule[]
}

interface PfDraft {
  name: string
  active: boolean
  protocol: Protocol
  target: string
  srcStart: string
  srcEnd: string
  dstStart: string
  dstEnd: string
  priority: number
}

const protoLabel: Record<Protocol, string> = { tcp: 'TCP', udp: 'UDP', tcpudp: 'TCP+UDP', gre: 'GRE' }

const GET = 'portforward/get'

function toDraft(r: PfRule): PfDraft {
  const s = (n?: number) => (n != null && n > 0 ? String(n) : '')
  return {
    name: r.name,
    active: r.active,
    protocol: r.protocol ?? 'tcp',
    target: r.target ?? '',
    srcStart: s(r.src?.start),
    srcEnd: s(r.src?.end),
    dstStart: s(r.dst?.start),
    dstEnd: s(r.dst?.end),
    priority: r.priority ?? 0,
  }
}

/** 공유기 저장 params: 추가는 name, 수정은 current(+바뀐 name). 꺼진 규칙은 대상·포트를 싣지 않는다. */
function toParams(d: PfDraft, current?: string): Record<string, unknown> {
  const p: Record<string, unknown> = {}
  if (current !== undefined) {
    p.current = current
    if (d.name !== current) p.name = d.name
  } else p.name = d.name
  p.active = d.active
  if (d.active) {
    p.protocol = d.protocol
    p.target = d.target
    if (d.protocol !== 'gre') {
      const src: Record<string, number> = { start: Number(d.srcStart) }
      const srcEnd = toNum(d.srcEnd)
      if (srcEnd != null && srcEnd > 0) src.end = srcEnd
      const dstStartRaw = toNum(d.dstStart)
      const dst: Record<string, number> = { start: dstStartRaw ?? Number(d.srcStart) }
      const dstEnd = toNum(d.dstEnd)
      if (dstEnd != null && dstEnd > 0) dst.end = dstEnd
      p.src = src
      p.dst = dst
    }
  }
  if (d.priority > 0) p.priority = d.priority
  return p
}

function validate(d: PfDraft, names: string[], current?: string): string | null {
  const name = d.name.trim()
  if (!name) return '규칙 이름을 입력하세요.'
  if (name !== current && names.includes(name)) return '같은 이름의 규칙이 이미 있습니다. 다른 이름을 쓰세요.'
  if (!d.active) return null
  if (!isValidIPv4(d.target)) return '내부 IP 주소를 192.168.0.10 같은 형식으로 입력하세요.'
  if (d.protocol === 'gre') return null
  if (!isPort(d.srcStart)) return '외부 포트는 1~65535 사이 숫자로 입력하세요.'
  if (d.srcEnd && (!isPort(d.srcEnd) || Number(d.srcEnd) < Number(d.srcStart)))
    return '외부 포트 범위의 끝은 시작보다 크거나 같아야 합니다.'
  if (d.dstStart && !isPort(d.dstStart)) return '내부 포트는 1~65535 사이 숫자로 입력하세요.'
  if (d.dstEnd && (!isPort(d.dstEnd) || Number(d.dstEnd) < Number(d.dstStart || d.srcStart)))
    return '내부 포트 범위의 끝은 시작보다 크거나 같아야 합니다.'
  return null
}

function RuleForm({ d, set }: { d: PfDraft; set: (path: string, v: unknown) => void }) {
  const off = !d.active
  const noPorts = d.protocol === 'gre'
  return (
    <>
      <Field label="규칙 이름" htmlFor="pf-name">
        <TextInput id="pf-name" value={d.name} maxLength={32} onChange={(e) => set('name', e.target.value)} autoFocus />
      </Field>
      <Field label="규칙 사용" hint={off ? '꺼 둔 규칙은 이름과 사용 여부만 저장됩니다.' : undefined}>
        <Switch checked={d.active} onChange={(v) => set('active', v)} label={d.active ? '켜짐' : '꺼짐'} />
      </Field>
      <Field label={<Term k="protocol">프로토콜</Term>}>
        <Segmented<Protocol>
          label="프로토콜"
          value={d.protocol}
          onChange={(v) => set('protocol', v)}
          options={(Object.keys(protoLabel) as Protocol[]).map((k) => ({ value: k, label: protoLabel[k] }))}
        />
      </Field>
      <Field label={<>내부 <Term k="ip">IP</Term> 주소</>} htmlFor="pf-target" hint="포트를 열어 줄 집 안 기기의 주소입니다.">
        <div className="rt-pair">
          <TextInput
            id="pf-target"
            className="num"
            value={d.target}
            disabled={off}
            placeholder="192.168.0.10"
            onChange={(e) => set('target', e.target.value.trim())}
          />
          <StationPicker pick="ip" onPick={(ip) => set('target', ip)} />
        </div>
      </Field>
      {!noPorts && (
        <>
          <Field label="외부 포트" hint="인터넷 쪽에서 들어오는 포트입니다. 범위가 아니면 끝을 비워 두세요.">
            <div className="rt-range">
              <TextInput
                aria-label="외부 포트 시작"
                inputMode="numeric"
                className="num"
                value={d.srcStart}
                disabled={off}
                onChange={(e) => set('srcStart', e.target.value.replace(/\D/g, ''))}
              />
              <span aria-hidden>~</span>
              <TextInput
                aria-label="외부 포트 끝"
                inputMode="numeric"
                className="num"
                value={d.srcEnd}
                disabled={off}
                placeholder="끝(선택)"
                onChange={(e) => set('srcEnd', e.target.value.replace(/\D/g, ''))}
              />
            </div>
          </Field>
          <Field label="내부 포트" hint="기기에서 받을 포트입니다. 비워 두면 외부 포트와 같게 저장합니다.">
            <div className="rt-range">
              <TextInput
                aria-label="내부 포트 시작"
                inputMode="numeric"
                className="num"
                value={d.dstStart}
                disabled={off}
                placeholder={d.srcStart || '시작'}
                onChange={(e) => set('dstStart', e.target.value.replace(/\D/g, ''))}
              />
              <span aria-hidden>~</span>
              <TextInput
                aria-label="내부 포트 끝"
                inputMode="numeric"
                className="num"
                value={d.dstEnd}
                disabled={off}
                placeholder="끝(선택)"
                onChange={(e) => set('dstEnd', e.target.value.replace(/\D/g, ''))}
              />
            </div>
          </Field>
        </>
      )}
    </>
  )
}

function ActiveToggle({ rule }: { rule: PfRule }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Switch
        checked={rule.active}
        disabled={busy || rule.fixed}
        label={<span className="sr-only">{rule.name} 사용</span>}
        onChange={async (v) => {
          setBusy(true)
          try {
            await rpc('portforward/set', toParams({ ...toDraft(rule), active: v }, rule.name))
            await qc.invalidateQueries({ queryKey: ['rpc', GET] })
            toast(v ? `${rule.name} 규칙을 켰습니다.` : `${rule.name} 규칙을 껐습니다.`)
          } catch (e) {
            toast(describeError(e), 'bad')
          } finally {
            setBusy(false)
          }
        }}
      />
    </span>
  )
}

const baseColumns: Column<PfRule>[] = [
  {
    key: 'name',
    header: '이름',
    sort: (r) => r.name,
    render: (r) => (
      <>
        <span className="cell-main">{r.name}</span>
        {r.fixed && <span className="cell-sub">고정 규칙</span>}
      </>
    ),
  },
  { key: 'proto', header: '프로토콜', width: '110px', render: (r) => <Tag>{protoLabel[r.protocol] ?? r.protocol}</Tag> },
  {
    key: 'src',
    header: '외부 포트',
    width: '130px',
    sort: (r) => r.src?.start ?? 0,
    render: (r) => <span className="num">{r.protocol === 'gre' ? '—' : portRange(r.src?.start, r.src?.end)}</span>,
  },
  {
    key: 'target',
    header: '내부 IP : 포트',
    sort: (r) => r.target,
    render: (r) => (
      <span className="num">
        {r.target}
        {r.protocol !== 'gre' && <span className="rt-dim"> : {portRange(r.dst?.start, r.dst?.end)}</span>}
      </span>
    ),
  },
]

export default function PortForward() {
  const qc = useQueryClient()
  const list = useRpc<PfList>(GET)
  const max = useRpc<number>('portforward/max')
  const cfg = useConfig<{ enable: boolean }>('portforward/config', { successMessage: '포트포워드 사용 설정을 저장했습니다.' })
  const user = list.data?.user ?? []
  const upnp = list.data?.upnp ?? []
  const names = user.map((r) => r.name)
  const enabled = cfg.original?.enable !== false

  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', GET] })

  const del = (type: 'user' | 'upnp') => async (rows: PfRule[]) => {
    if (rows.some((r) => r.fixed)) throw new Error('고정 규칙은 삭제할 수 없습니다. 선택에서 빼고 다시 시도하세요.')
    await rpc('portforward/del', { type, list: rows.map((r) => r.name) })
    await refresh()
  }

  return (
    <Page
      title="포트포워드"
      description={<>인터넷에서 특정 <Term k="port">포트</Term>로 들어오는 연결을 집 안 기기로 전달합니다(<Term k="portForward">포트포워드</Term>). 원격 데스크톱, 게임 서버, NAS 접속 등에 씁니다.</>}
    >
      <Section title="포트포워드 사용">
        <ConfigForm cfg={cfg}>
          {(d) => (
            <Field label="포트포워드" inline hint="끄면 아래 규칙이 모두 멈춥니다. 규칙은 지워지지 않습니다.">
              <Switch checked={d.enable} onChange={(v) => cfg.set('enable', v)} label={d.enable ? '사용' : '사용 안 함'} />
            </Field>
          )}
        </ConfigForm>
      </Section>

      <Section
        title="사용자 규칙"
        description={enabled ? '직접 만든 규칙입니다. 줄을 누르면 고칠 수 있습니다.' : '포트포워드가 꺼져 있어 규칙이 동작하지 않습니다.'}
        flush
      >
        <div className={enabled ? undefined : 'rt-muted'}>
          <CrudList<PfRule, PfDraft>
            rows={list.data ? user : undefined}
            loading={list.isLoading}
            error={list.error}
            onRetry={() => list.refetch()}
            rowKey={(r) => r.name}
            itemLabel={(r) => r.name}
            max={max.data}
            addLabel="규칙 추가"
            prefillParam="new"
            columns={[
              { key: 'active', header: '사용', width: '72px', render: (r) => <ActiveToggle rule={r} /> },
              ...baseColumns,
            ]}
            newDraft={() => ({
              name: '',
              active: true,
              protocol: 'tcp',
              target: '',
              srcStart: '',
              srcEnd: '',
              dstStart: '',
              dstEnd: '',
              priority: 0,
            })}
            toDraft={toDraft}
            renderForm={(d, set) => <RuleForm d={d} set={set} />}
            onCreate={async (d) => {
              const v = validate(d, names)
              if (v) throw new Error(v)
              await rpc('portforward/add', toParams({ ...d, name: d.name.trim() }))
              await refresh()
            }}
            onUpdate={async (d, orig) => {
              const v = validate(d, names, orig.name)
              if (v) throw new Error(v)
              await rpc('portforward/set', toParams({ ...d, name: d.name.trim() }, orig.name))
              await refresh()
            }}
            onDelete={del('user')}
            empty={<Empty title="등록된 사용자 규칙이 없습니다.">규칙 추가를 누르면 외부 포트를 집 안 기기로 넘기는 규칙을 만들 수 있습니다.</Empty>}
          />
        </div>
      </Section>

      <Section
        title={<><Term k="upnp">UPnP</Term> 규칙</>}
        description="게임기·앱이 UPnP 로 스스로 연 포트입니다. 고칠 수는 없고 지울 수만 있습니다."
        flush
      >
        <CrudList<PfRule, PfDraft>
          rows={list.data ? upnp : undefined}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          rowKey={(r) => `${r.name}|${r.target}|${r.src?.start}`}
          itemLabel={(r) => r.name}
          columns={[
            {
              key: 'active',
              header: '상태',
              width: '96px',
              render: (r) => <Status tone={r.active ? 'ok' : 'idle'}>{r.active ? '동작' : '꺼짐'}</Status>,
            },
            ...baseColumns,
          ]}
          onDelete={del('upnp')}
          empty={<Empty title="등록된 UPnP 규칙이 없습니다.">기기가 UPnP 로 포트를 열면 여기에 나타납니다.</Empty>}
        />
      </Section>
    </Page>
  )
}
