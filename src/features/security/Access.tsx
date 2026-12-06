import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, useConfig } from '../../components/patterns'
import { Button, Checkbox, Dialog, Empty, ErrorNotice, Field, KeyValue, Notice, Section, Segmented, Skeleton, Status, Switch, TextInput } from '../../components/ui'
import { toast } from '../../components/toast'
import { isValidIPv4 } from '../../lib/format'
import { ipInRange, ipToNum, isPort, useSession } from '../routing/shared'
import './security.css'
import { Term } from '../../components/Term'
import { CONSOLE_HOST } from '../../lib/console'

type Ntag = 'lan' | 'wan1'

interface AclRule {
  hostname?: string | null
  sip?: string | null
  eip?: string | null
  desc?: string | null
  static?: boolean
}

interface Acl {
  ntag: Ntag
  open: { flag: boolean; port: number }
  filter: { flag: boolean; whitelist: { max: number; rules: AclRule[] } }
}

interface RuleDraft {
  mode: 'ip' | 'host'
  sip: string
  eip: string
  hostname: string
  desc: string
}

const GET = 'acl/config'
const AUTO_DESC = '자동 항목'

const ntagLabel: Record<Ntag, string> = { lan: '내부', wan1: '외부' }

function ruleText(r: AclRule): string {
  if (r.hostname) return r.hostname
  if (r.eip && r.eip !== r.sip) return `${r.sip} ~ ${r.eip}`
  return r.sip ?? ''
}

function ruleKey(r: AclRule): string {
  return r.hostname ? `h:${r.hostname}` : `i:${r.sip}-${r.eip ?? ''}`
}

function ruleRef(r: AclRule): Record<string, string> {
  if (r.hostname) return { hostname: r.hostname }
  const o: Record<string, string> = { sip: r.sip ?? '' }
  if (r.eip) o.eip = r.eip
  return o
}

function covers(rules: AclRule[], ip?: string): boolean {
  if (!ip) return false
  return rules.some((r) => !r.hostname && r.sip && ipInRange(ip, r.sip, r.eip))
}

function FilterSwitch({ acl, myIp, isMine }: { acl: Acl; myIp?: string; isMine: boolean }) {
  const qc = useQueryClient()
  const [asking, setAsking] = useState<boolean | null>(null)
  const [letMeIn, setLetMeIn] = useState(true)
  const [busy, setBusy] = useState(false)
  const on = acl.filter.flag
  const coveredNow = covers(acl.filter.whitelist.rules, myIp)
  const lockRisk = asking === true && isMine && !coveredNow
  const label = ntagLabel[acl.ntag]

  const apply = async () => {
    if (asking === null) return
    setBusy(true)
    try {
      const params: Record<string, unknown> = { ntag: acl.ntag, filter: { flag: asking } }
      if (lockRisk && letMeIn) params.let_me_in = AUTO_DESC
      await rpc(GET, params)
      await qc.invalidateQueries({ queryKey: ['rpc', GET] })
      toast(asking ? `${label} 접속 보안을 켰습니다.` : `${label} 접속 보안을 껐습니다.`)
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
        label={`${label} 접속 보안`}
        inline
        hint={
          acl.ntag === 'lan'
            ? '켜면 아래 허용 목록에 있는 집 안 기기만 공유기 관리 화면에 들어올 수 있습니다.'
            : '켜면 아래 허용 목록에 있는 외부 주소만 원격 관리 포트로 들어올 수 있습니다.'
        }
      >
        <Switch
          checked={on}
          onChange={(v) => {
            setLetMeIn(true)
            setAsking(v)
          }}
          label={on ? '사용' : '사용 안 함'}
        />
      </Field>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking ? `${label} 접속 보안을 켤까요?` : `${label} 접속 보안을 끌까요?`}
        tone={asking ? 'danger' : undefined}
        actions={
          <>
            <Button onClick={() => setAsking(null)}>취소</Button>
            <Button tone={asking ? 'danger' : 'primary'} busy={busy} onClick={apply}>
              {asking ? '켜기' : '끄기'}
            </Button>
          </>
        }
      >
        {asking ? (
          lockRisk ? (
            <>
              <p>
                이 콘솔은 {CONSOLE_HOST}(<b className="num">{myIp}</b>)를 거쳐 공유기에 들어옵니다. 이 주소가 허용 목록에 없어서, 그대로 켜면{' '}
                <b>이 콘솔이 바로 막힙니다.</b> 되돌리려면 허용 목록에 있는 기기에서 직접 접속하거나 공유기를 초기화해야 합니다.
              </p>
              <Checkbox
                checked={letMeIn}
                onChange={setLetMeIn}
                label={`지금 접속한 주소(${myIp})를 허용 목록에 자동으로 넣고 켜기`}
              />
              {!letMeIn && <p className="sc-bad">자동 추가를 끄고 켜면 이 콘솔 접속이 끊깁니다.</p>}
            </>
          ) : (
            <p>허용 목록에 없는 주소에서는 공유기 관리 화면에 들어올 수 없게 됩니다.</p>
          )
        ) : (
          <p>모든 주소에서 관리 화면 접속을 받습니다(관리자 로그인은 그대로 필요합니다).</p>
        )}
      </Dialog>
    </>
  )
}

function Whitelist({ acl, myIp, isMine }: { acl: Acl; myIp?: string; isMine: boolean }) {
  const qc = useQueryClient()
  const wl = acl.filter.whitelist
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', GET] })
  return (
    <CrudList<AclRule, RuleDraft>
      rows={wl.rules}
      loading={false}
      error={null}
      rowKey={ruleKey}
      itemLabel={(r) => (r.desc ? `${r.desc} (${ruleText(r)})` : ruleText(r))}
      max={wl.max}
      addLabel="허용 주소 추가"
      columns={[
        {
          key: 'addr',
          header: '허용 주소',
          sort: (r) => (r.sip ? ipToNum(r.sip) : 0),
          render: (r) => (
            <>
              <span className="cell-main num">{ruleText(r)}</span>
              {isMine && myIp && !r.hostname && r.sip && ipInRange(myIp, r.sip, r.eip) && <span className="cell-sub">이 콘솔 접속 주소 포함</span>}
            </>
          ),
        },
        { key: 'desc', header: '설명', render: (r) => r.desc || <span className="sc-dim">—</span> },
      ]}
      newDraft={() => ({ mode: 'ip', sip: '', eip: '', hostname: '', desc: '' })}
      validate={(d) => {
        if (!d.desc.trim()) return '설명을 입력하세요.'
        if (d.mode === 'host') return d.hostname.trim() ? null : '허용할 호스트 이름을 입력하세요.'
        if (!isValidIPv4(d.sip)) return 'IP 주소를 바르게 입력하세요.'
        if (d.eip && !isValidIPv4(d.eip)) return '범위 끝 주소를 바르게 입력하세요.'
        if (d.eip && ipToNum(d.eip) < ipToNum(d.sip)) return 'IP 주소 범위가 잘못되었습니다. 끝 주소가 시작보다 커야 합니다.'
        if (covers(wl.rules, d.sip) && (!d.eip || covers(wl.rules, d.eip))) return '이미 등록된 주소입니다.'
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
                { value: 'ip', label: 'IP 주소' },
                { value: 'host', label: '호스트 이름' },
              ]}
            />
          </Field>
          {d.mode === 'ip' ? (
            <Field label="허용할 IP 주소" hint="범위가 아니면 끝을 비워 두세요.">
              <div className="sc-pair">
                <TextInput aria-label="시작 IP" className="num" value={d.sip} onChange={(e) => set('sip', e.target.value.trim())} autoFocus />
                <TextInput aria-label="끝 IP" className="num" placeholder="끝(선택)" value={d.eip} onChange={(e) => set('eip', e.target.value.trim())} />
              </div>
              {isMine && myIp && (
                <div>
                  <button type="button" className="sc-link" onClick={() => (set('sip', myIp), set('eip', ''))}>
                    이 콘솔 접속 주소({myIp}) 넣기
                  </button>
                </div>
              )}
            </Field>
          ) : (
            <Field label="호스트 이름" hint="DDNS 주소처럼 IP 가 바뀌는 곳을 허용할 때 씁니다.">
              <TextInput value={d.hostname} placeholder="myhome.iptime.org" onChange={(e) => set('hostname', e.target.value.trim())} />
            </Field>
          )}
          <Field label="설명" htmlFor="acl-desc">
            <TextInput id="acl-desc" value={d.desc} maxLength={32} onChange={(e) => set('desc', e.target.value)} />
          </Field>
        </>
      )}
      onCreate={async (d) => {
        const p: Record<string, string> = { ntag: acl.ntag, desc: d.desc.trim() }
        if (d.mode === 'host') p.hostname = d.hostname
        else {
          p.sip = d.sip
          if (d.eip) p.eip = d.eip
        }
        await rpc('acl/whitelist/add', p)
        await refresh()
      }}
      onDelete={async (rows) => {
        if (isMine && acl.filter.flag && covers(wl.rules, myIp)) {
          const left = wl.rules.filter((r) => !rows.some((x) => ruleKey(x) === ruleKey(r)))
          if (!covers(left, myIp))
            throw new Error(
              `이 항목을 지우면 이 콘솔(${myIp})이 바로 막힙니다. 먼저 ${ntagLabel[acl.ntag]} 접속 보안을 끄거나 이 주소를 포함한 다른 항목을 추가하세요.`,
            )
        }
        await rpc('acl/whitelist/del', { ntag: acl.ntag, rules: rows.map(ruleRef) })
        await refresh()
      }}
      empty={<Empty title="허용 주소가 없습니다.">허용 주소 추가를 눌러 관리 화면에 들어올 수 있는 주소를 등록하세요.</Empty>}
    />
  )
}

function RemotePort() {
  const cfg = useConfig<Acl[]>(GET, {
    toParams: (d) => {
      const w = d.find((a) => a.ntag === 'wan1')!
      return { ntag: 'wan1', open: { flag: w.open.flag, port: Number(w.open.port) } }
    },
    successMessage: '원격 관리 포트 설정을 저장했습니다.',
  })
  return (
    <ConfigForm
      cfg={cfg}
      confirm={(d, o) => {
        const w = d.find((a) => a.ntag === 'wan1')
        const ow = o.find((a) => a.ntag === 'wan1')
        if (!w || !ow) return null
        if (ow.open.flag && !w.open.flag)
          return (
            <p>
              원격 관리 포트를 끄면 인터넷에서 공유기 주소로 직접 들어오는 관리 접속이 끊깁니다. 이 콘솔은 Cloudflare Tunnel 로 집 안을 거쳐 들어오므로 영향이
              없습니다.
            </p>
          )
        if (w.open.port !== ow.open.port)
          return <p>원격 관리 포트를 {w.open.port} 번으로 바꿉니다. 기존 포트 번호로 접속하던 외부 기기는 새 번호로 다시 접속해야 합니다.</p>
        return null
      }}
    >
      {(d) => {
        const i = d.findIndex((a) => a.ntag === 'wan1')
        if (i < 0) return <Notice tone="info" title="공유기가 외부 관리 설정을 주지 않았습니다." />
        const w = d[i]
        const portOk = isPort(w.open.port)
        return (
          <>
            <Field label="원격 관리 포트" inline hint="인터넷에서 공유기 관리 화면에 직접 들어올 때 쓰는 포트입니다. 쓰지 않으면 꺼 두는 것이 안전합니다.">
              <Switch checked={w.open.flag} onChange={(v) => cfg.set([i, 'open', 'flag'], v)} label={w.open.flag ? '사용' : '사용 안 함'} />
            </Field>
            <Field label="포트 번호" inline error={portOk ? undefined : '1~65535 사이 숫자로 입력하세요.'}>
              <TextInput
                inputMode="numeric"
                className="num"
                value={String(w.open.port ?? '')}
                disabled={!w.open.flag}
                onChange={(e) => cfg.set([i, 'open', 'port'], Number(e.target.value.replace(/\D/g, '') || 0))}
              />
            </Field>
          </>
        )
      }}
    </ConfigForm>
  )
}

export default function Access() {
  const session = useSession()
  const q = useRpc<Acl[]>(GET)
  const myIp = session.data?.ip
  const myLoc = session.data?.location
  const lan = q.data?.find((a) => a.ntag === 'lan')
  const wan = q.data?.find((a) => a.ntag === 'wan1')

  return (
    <Page
      title="관리 접근 제한"
      description={<>공유기 관리 화면에 들어올 수 있는 주소를 정합니다(<Term k="acl">접근 제한</Term>). 잘못 잠그면 이 콘솔도 막히니 바꾸기 전에 허용 목록을 꼭 확인하세요.</>}
    >
      <Notice tone="warn" title={`이 콘솔은 ${CONSOLE_HOST}${myIp ? `(${myIp})` : ''}를 거쳐 공유기에 접속합니다.`}>
        내부 접속 보안을 켤 때 이 주소가 허용 목록에 없으면 콘솔이 즉시 막힙니다. 막히면 허용된 기기에서 192.168.0.1 로 직접 접속해 되돌려야 합니다.
      </Notice>

      {q.isLoading ? (
        <Skeleton rows={6} />
      ) : q.isError ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          {lan && (
            <Section title="내부 접속 보안" description="집 안(LAN)에서 관리 화면에 들어오는 기기를 제한합니다.">
              <FilterSwitch acl={lan} myIp={myIp} isMine={myLoc === 'lan'} />
              <Field label="현재 상태" inline>
                {lan.filter.flag ? (
                  covers(lan.filter.whitelist.rules, myIp) || myLoc !== 'lan' ? (
                    <Status tone="ok">사용 중 · 이 콘솔 주소 허용됨</Status>
                  ) : (
                    <Status tone="bad">사용 중 · 이 콘솔 주소가 목록에 없음</Status>
                  )
                ) : (
                  <Status tone="idle">사용 안 함 · 모든 내부 기기 허용</Status>
                )}
              </Field>
              <KeyValue items={[{ k: '내부 관리 포트', v: <span className="num">{lan.open.port}</span> }]} />
            </Section>
          )}
          {lan && (
            <Section title={<>내부 <Term k="whitelist">허용 목록</Term></>} flush>
              <Whitelist acl={lan} myIp={myIp} isMine={myLoc === 'lan'} />
            </Section>
          )}

          {wan && (
            <Section title={<Term k="remoteMgmt">원격 관리</Term>} description="인터넷에서 공유기 관리 화면에 직접 들어오는 경로입니다.">
              <RemotePort />
            </Section>
          )}
          {wan && (
            <Section title="외부 접속 보안" description="원격 관리 포트로 들어오는 외부 주소를 제한합니다. 원격 관리 포트가 켜져 있어야 의미가 있습니다.">
              <FilterSwitch acl={wan} myIp={myIp} isMine={myLoc === 'wan' || myLoc === 'wan1'} />
            </Section>
          )}
          {wan && (
            <Section title="외부 허용 목록" flush>
              <Whitelist acl={wan} myIp={myIp} isMine={myLoc === 'wan' || myLoc === 'wan1'} />
            </Section>
          )}
        </>
      )}
    </Page>
  )
}
