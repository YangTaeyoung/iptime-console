import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ActionButton, CrudList, DataTable, Page } from '../../components/patterns'
import { Button, Checkbox, Dialog, Empty, ErrorNotice, Field, Notice, Section, Segmented, Skeleton, Status, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { toast } from '../../components/toast'
import { formatNumber, isValidIPv4 } from '../../lib/format'
import { ipToNum } from '../routing/shared'
import './security.css'
import { Term } from '../../components/Term'

type Policy = 'drop' | 'accept'
type Mode = 'off' | Policy

interface Country {
  name: string
  code: string
}

interface GeoInfo {
  enable: boolean
  policy: Policy
  drop_list: Country[]
  accept_list: Country[]
}

interface PCount {
  list: { code: string; pcount: number }[]
  total: number
}

interface White {
  id: number
  hostname?: string | null
  sip?: string | null
  eip?: string | null
  desc?: string | null
}

interface WhiteDraft {
  id?: number
  mode: 'ip' | 'host'
  sip: string
  eip: string
  hostname: string
  desc: string
}

const GET = 'geoip/get'
const WLIST = 'geoip/white/list'
const CLIST = 'geoip/country/list'

const modeLabel: Record<Mode, string> = { off: '꺼짐', drop: '국가 차단', accept: '국가 허용' }

function ModeSwitch({ info }: { info: GeoInfo }) {
  const qc = useQueryClient()
  const current: Mode = info.enable ? info.policy : 'off'
  const [asking, setAsking] = useState<Mode | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = async () => {
    if (!asking) return
    setBusy(true)
    try {
      if (asking === 'off') await rpc('geoip/enable', false)
      else {
        await rpc('geoip/policy/set', { policy: asking, code: [] })
        await rpc('geoip/enable', true)
      }
      await qc.invalidateQueries({ queryKey: ['rpc', GET] })
      toast(`국가별 차단을 '${modeLabel[asking]}'(으)로 바꿨습니다.`)
      setAsking(null)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Field
        label="동작 방식"
        inline
        hint="국가 차단은 고른 나라에서 오는 외부 접속을 막고, 국가 허용은 고른 나라만 받습니다. 집 안 기기의 인터넷 사용에는 영향이 없습니다."
      >
        <Segmented<Mode>
          label="동작 방식"
          value={current}
          onChange={(v) => v !== current && setAsking(v)}
          options={(['off', 'drop', 'accept'] as Mode[]).map((m) => ({ value: m, label: modeLabel[m] }))}
        />
      </Field>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`국가별 차단을 '${asking ? modeLabel[asking] : ''}'(으)로 바꿀까요?`}
        tone={asking === 'accept' ? 'danger' : undefined}
        actions={
          <>
            <Button onClick={() => setAsking(null)}>취소</Button>
            <Button tone={asking === 'accept' ? 'danger' : 'primary'} busy={busy} onClick={apply}>
              바꾸기
            </Button>
          </>
        }
      >
        {asking === 'accept' && (
          <p>
            국가 허용은 목록에 넣은 나라에서 오는 외부 접속만 받습니다. 목록이 비어 있으면 포트포워드·원격 관리·VPN 같은 외부 접속이 모두 막힐 수 있습니다. 이
            콘솔은 집 안을 거쳐 들어오므로 영향이 없습니다.
          </p>
        )}
        {asking === 'drop' && <p>목록에 넣은 나라에서 들어오는 외부 접속을 막습니다.</p>}
        {asking === 'off' && <p>나라와 상관없이 외부 접속을 받습니다. 목록은 지워지지 않습니다.</p>}
      </Dialog>
    </>
  )
}

function AddCountries({ policy, existing, onClose }: { policy: Policy; existing: string[]; onClose: () => void }) {
  const qc = useQueryClient()
  const list = useRpc<Country[]>(CLIST, undefined, { staleTime: 5 * 60_000 })
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const candidates = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return (list.data ?? [])
      .filter((c) => !existing.includes(c.code))
      .filter((c) => !f || c.name.toLowerCase().includes(f) || c.code.toLowerCase().includes(f))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  }, [list.data, existing, filter])

  const save = async () => {
    setBusy(true)
    try {
      await rpc('geoip/policy/set', { policy, code: [...picked] })
      await qc.invalidateQueries({ queryKey: ['rpc', GET] })
      toast(`${picked.size}개 나라를 추가했습니다.`)
      onClose()
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={policy === 'drop' ? '차단할 나라 추가' : '허용할 나라 추가'}
      actions={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button tone="primary" busy={busy} disabled={!picked.size} onClick={save}>
            {picked.size ? `${picked.size}개 추가` : '추가'}
          </Button>
        </>
      }
    >
      {list.isLoading ? (
        <Skeleton rows={6} />
      ) : list.isError ? (
        <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <Notice tone="warn" title="국가 목록이 비어 있습니다.">
          아래 '국가 DB' 에서 다운로드를 먼저 실행하세요.
        </Notice>
      ) : (
        <div className="form-stack">
          <TextInput placeholder="나라 이름이나 코드로 찾기" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="나라 찾기" autoFocus />
          <div className="sc-country-list">
            {candidates.map((c) => (
              <Checkbox
                key={c.code}
                checked={picked.has(c.code)}
                onChange={(v) => {
                  const n = new Set(picked)
                  if (v) n.add(c.code)
                  else n.delete(c.code)
                  setPicked(n)
                }}
                label={`${c.name} (${c.code})`}
              />
            ))}
            {!candidates.length && <p className="sc-dim">맞는 나라가 없습니다.</p>}
          </div>
        </div>
      )}
    </Dialog>
  )
}

function CountryList({ info }: { info: GeoInfo }) {
  const qc = useQueryClient()
  const pcount = useRpc<PCount>('geoip/blocked/pcount', undefined, { refetchInterval: 30_000 })
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Country | null>(null)
  const [busy, setBusy] = useState(false)
  const policy = info.policy
  const list = policy === 'accept' ? info.accept_list : info.drop_list
  const countOf = (code: string) => pcount.data?.list.find((x) => x.code === code)?.pcount

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    try {
      await rpc('geoip/policy/remove', { policy, code: [removing.code] })
      await rpc('geoip/enable', info.enable)
      await qc.invalidateQueries({ queryKey: ['rpc', GET] })
      toast(`${removing.name} 을(를) 목록에서 뺐습니다.`)
      setRemoving(null)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="crud-toolbar">
        <div className="crud-toolbar-left">
          <span className="crud-count num">{list.length}개 나라</span>
          {policy === 'drop' && pcount.data && <span className="crud-count num">· 지금까지 차단 {formatNumber(pcount.data.total)}건</span>}
        </div>
        <div className="crud-toolbar-right">
          <Button tone="primary" size="s" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            나라 추가
          </Button>
        </div>
      </div>
      <DataTable<Country>
        rows={list}
        rowKey={(c) => c.code}
        columns={[
          { key: 'name', header: '나라', sort: (c) => c.name, render: (c) => <span className="cell-main">{c.name}</span> },
          { key: 'code', header: '코드', width: '90px', render: (c) => <span className="mono">{c.code}</span> },
          ...(policy === 'drop'
            ? [
                {
                  key: 'count',
                  header: '차단 건수',
                  align: 'right' as const,
                  sort: (c: Country) => countOf(c.code) ?? 0,
                  render: (c: Country) => <span className="num">{formatNumber(countOf(c.code) ?? 0)}</span>,
                },
              ]
            : []),
          {
            key: 'del',
            header: <span className="sr-only">빼기</span>,
            width: '80px',
            align: 'right',
            render: (c) => (
              <Button size="s" tone="ghost" onClick={() => setRemoving(c)}>
                빼기
              </Button>
            ),
          },
        ]}
        empty={
          <Empty title={policy === 'drop' ? '외부 접속 차단 국가가 없습니다.' : '외부 접속 허용 국가가 없습니다.'}>
            나라 추가를 눌러 {policy === 'drop' ? '막을' : '받을'} 나라를 고르세요.
          </Empty>
        }
      />
      {adding && <AddCountries policy={policy} existing={list.map((c) => c.code)} onClose={() => setAdding(false)} />}
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`${removing?.name ?? ''} 을(를) 목록에서 뺄까요?`}
        tone={policy === 'accept' ? 'danger' : undefined}
        actions={
          <>
            <Button onClick={() => setRemoving(null)}>취소</Button>
            <Button tone={policy === 'accept' ? 'danger' : 'primary'} busy={busy} onClick={remove}>
              빼기
            </Button>
          </>
        }
      >
        <p>
          {policy === 'accept'
            ? '이 나라에서 오는 외부 접속이 막히게 됩니다.'
            : '이 나라에서 오는 외부 접속을 다시 받게 됩니다.'}
        </p>
      </Dialog>
    </>
  )
}

function WhiteList() {
  const qc = useQueryClient()
  const q = useRpc<White[]>(WLIST)
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', WLIST] })
  const text = (r: White) => r.hostname || (r.eip && r.eip !== r.sip ? `${r.sip} ~ ${r.eip}` : r.sip) || ''
  const toParams = (d: WhiteDraft) => {
    const p: Record<string, unknown> = {}
    if (d.id != null) p.id = d.id
    if (d.mode === 'host') p.hostname = d.hostname
    else {
      p.sip = d.sip
      p.eip = d.eip || d.sip
    }
    p.desc = d.desc.trim()
    return p
  }
  return (
    <CrudList<White, WhiteDraft>
      rows={q.data}
      loading={q.isLoading}
      error={q.error}
      onRetry={() => q.refetch()}
      rowKey={(r) => String(r.id)}
      itemLabel={(r) => (r.desc ? `${r.desc} (${text(r)})` : text(r))}
      addLabel="허용 주소 추가"
      columns={[
        { key: 'addr', header: '주소', sort: (r) => (r.sip ? ipToNum(r.sip) : 0), render: (r) => <span className="cell-main num">{text(r)}</span> },
        { key: 'desc', header: '설명', render: (r) => r.desc || <span className="sc-dim">—</span> },
      ]}
      newDraft={() => ({ mode: 'ip', sip: '', eip: '', hostname: '', desc: '' })}
      toDraft={(r) => ({
        id: r.id,
        mode: r.hostname ? 'host' : 'ip',
        sip: r.sip ?? '',
        eip: r.eip && r.eip !== r.sip ? r.eip : '',
        hostname: r.hostname ?? '',
        desc: r.desc ?? '',
      })}
      validate={(d) => {
        if (!d.desc.trim()) return '설명을 입력하세요.'
        if (d.mode === 'host') return d.hostname.trim() ? null : '호스트 이름을 입력하세요.'
        if (!isValidIPv4(d.sip)) return 'IP 주소를 바르게 입력하세요.'
        if (d.eip && (!isValidIPv4(d.eip) || ipToNum(d.eip) < ipToNum(d.sip))) return 'IP 주소 범위가 잘못되었습니다. 끝 주소가 시작보다 커야 합니다.'
        return null
      }}
      renderForm={(d, set) => (
        <>
          <Field label="입력 방식">
            <Segmented<'ip' | 'host'>
              label="입력 방식"
              value={d.mode}
              onChange={(v) => set('mode', v)}
              options={[
                { value: 'ip', label: 'IP 범위' },
                { value: 'host', label: '호스트 이름' },
              ]}
            />
          </Field>
          {d.mode === 'ip' ? (
            <Field label="IP 주소 허용 범위" hint="범위가 아니면 끝을 비워 두세요.">
              <div className="sc-pair">
                <TextInput aria-label="시작 IP" className="num" value={d.sip} onChange={(e) => set('sip', e.target.value.trim())} autoFocus />
                <TextInput aria-label="끝 IP" className="num" placeholder="끝(선택)" value={d.eip} onChange={(e) => set('eip', e.target.value.trim())} />
              </div>
            </Field>
          ) : (
            <Field label="호스트 이름">
              <TextInput value={d.hostname} placeholder="myoffice.iptime.org" onChange={(e) => set('hostname', e.target.value.trim())} />
            </Field>
          )}
          <Field label="설명" htmlFor="gw-desc">
            <TextInput id="gw-desc" value={d.desc} maxLength={32} onChange={(e) => set('desc', e.target.value)} />
          </Field>
        </>
      )}
      onCreate={async (d) => {
        await rpc('geoip/white/set', toParams({ ...d, id: undefined }))
        await refresh()
      }}
      onUpdate={async (d) => {
        await rpc('geoip/white/set', toParams(d))
        await refresh()
      }}
      onDelete={async (rows) => {
        await rpc(
          'geoip/white/remove',
          rows.map((r) => r.id),
        )
        await refresh()
      }}
      empty={<Empty title="접속 허용 주소가 없습니다.">허용 주소 추가를 누르면 나라와 상관없이 그 주소의 접속을 받습니다.</Empty>}
    />
  )
}

function CountryDb() {
  const qc = useQueryClient()
  const countries = useRpc<Country[]>(CLIST, undefined, { staleTime: 5 * 60_000 })
  const empty = countries.data !== undefined && countries.data.length === 0
  const status = useRpc<boolean>('geoip/db/download', { mode: 'status' }, { enabled: empty, refetchInterval: (q) => (q.state.data ? 3000 : false) })
  if (countries.isLoading) return <Skeleton rows={2} />
  const updating = status.data === true
  return (
    <>
      <Field label="국가 DB" inline hint="IP 주소가 어느 나라 것인지 판단하는 데이터입니다. 비어 있으면 나라를 고를 수 없습니다.">
        {updating ? (
          <Status tone="info">다운로드 중…</Status>
        ) : empty ? (
          <Status tone="warn">다운로드 필요</Status>
        ) : (
          <Status tone="ok">{countries.data?.length ?? 0}개 나라</Status>
        )}
      </Field>
      <Field label="DB 갱신" inline>
        <div>
          <ActionButton
            label={empty ? 'DB 다운로드' : 'DB 다시 다운로드'}
            method="geoip/db/download"
            params={{ mode: 'update' }}
            confirmTitle="국가 DB 를 다운로드할까요?"
            confirmBody={<p>공유기가 인터넷에서 국가 DB 를 다운로드합니다. 몇 분 걸릴 수 있고, 그동안 국가 목록이 비어 보일 수 있습니다.</p>}
            done="국가 DB 다운로드를 시작했습니다."
            onDone={() => {
              qc.invalidateQueries({ queryKey: ['rpc', 'geoip/db/download'] })
              setTimeout(() => qc.invalidateQueries({ queryKey: ['rpc', CLIST] }), 5000)
            }}
          />
        </div>
      </Field>
    </>
  )
}

export default function GeoIp() {
  const info = useRpc<GeoInfo>(GET)
  const d = info.data
  return (
    <Page
      title="국가별 차단"
      description={<>인터넷에서 공유기로 들어오는 접속(<Term k="portForward">포트포워드</Term>·<Term k="remoteMgmt">원격 관리</Term>·<Term k="vpn">VPN</Term> 등)을 <Term k="geoip">나라별로</Term> 막거나 허용합니다. 집 안 기기의 웹 사용에는 영향이 없습니다.</>}
    >
      {info.isLoading ? (
        <Skeleton rows={6} />
      ) : info.isError || !d ? (
        <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
      ) : (
        <>
          <Section title="동작 방식">
            <ModeSwitch info={d} />
          </Section>
          <Section
            title={d.policy === 'accept' ? '외부 접속 허용 국가' : '외부 접속 차단 국가'}
            description={!d.enable ? '국가별 차단이 꺼져 있어 이 목록은 지금 동작하지 않습니다.' : undefined}
            flush
          >
            <div className={d.enable ? undefined : 'sc-dimmed'}>
              <CountryList info={d} />
            </div>
          </Section>
          <Section title={<Term k="whitelist">접속 허용 주소</Term>} description="여기 넣은 주소는 나라와 상관없이 항상 접속을 받습니다. 회사·자주 쓰는 VPN 주소를 넣어 두세요." flush>
            <WhiteList />
          </Section>
          <Section title="국가 DB">
            <CountryDb />
          </Section>
        </>
      )}
    </Page>
  )
}
