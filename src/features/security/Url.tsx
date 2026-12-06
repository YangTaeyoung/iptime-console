import { useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, useConfig } from '../../components/patterns'
import { Empty, Field, Section, Switch, TextInput } from '../../components/ui'
import { isValidIPv4 } from '../../lib/format'
import { ipToNum, StationPicker, useSession } from '../routing/shared'
import { FirewallRules, useFirewallMax } from './FirewallRules'
import './security.css'
import { CONSOLE_HOST } from '../../lib/console'

interface UrlRedirConfig {
  enable: boolean
  url: string
  autoconfirm: boolean
  cycle: number
  fontsize: number
  whitelist?: string | null
  btnmsg?: string | null
  usermsg?: string | null
  allowmsg?: string | null
}

interface FreeDevice {
  ip: { start: string; end: string }
  desc?: string | null
}

interface FreeDraft {
  start: string
  end: string
  desc: string
}

const FREE = 'urlredir/freedevice/show'

function RedirForm() {
  const session = useSession()
  const cfg = useConfig<UrlRedirConfig>('urlredir/config', {
    toParams: (d) => ({
      enable: d.enable,
      url: d.url,
      autoconfirm: d.autoconfirm,
      cycle: d.cycle,
      whitelist: d.whitelist ?? null,
      btnmsg: d.btnmsg ?? null,
      usermsg: d.usermsg ?? null,
      allowmsg: d.allowmsg ?? null,
      fontsize: d.fontsize,
    }),
    successMessage: '공지 연결 설정을 저장했습니다.',
  })
  return (
    <ConfigForm
      cfg={cfg}
      confirm={(d, o) =>
        d.enable && !o.enable ? (
          <>
            <p>
              켜면 집 안 모든 기기의 첫 인터넷 접속이 <b>{d.url || '(주소 없음)'}</b> 로 넘어갑니다. 예외 기기에 넣지 않은 기기는 확인 전까지 인터넷이
              안 되는 것처럼 보입니다.
            </p>
            <p>이 콘솔이 거치는 {CONSOLE_HOST}{session.data?.ip ? `(${session.data.ip})` : ''}를 예외 기기에 먼저 넣어 두는 것을 권합니다.</p>
          </>
        ) : null
      }
    >
      {(d) => {
        const off = !d.enable
        return (
          <>
            <Field label="공지 연결" inline hint="기기가 처음 인터넷에 접속할 때 정한 주소로 한 번 연결합니다.">
              <Switch checked={d.enable} onChange={(v) => cfg.set('enable', v)} label={d.enable ? '사용' : '사용 안 함'} />
            </Field>
            <div className={off ? 'sc-muted' : undefined} aria-disabled={off}>
              <Field label="공지 주소" inline htmlFor="ur-url">
                <TextInput
                  id="ur-url"
                  value={d.url}
                  placeholder="http://example.com/notice"
                  disabled={off}
                  onChange={(e) => cfg.set('url', e.target.value.trim())}
                />
              </Field>
              <Field label="다시 연결 주기" inline hint="이 시간이 지나면 다시 공지로 연결합니다. 5분 단위로 입력하세요. 0 이면 한 번만 연결합니다.">
                <TextInput
                  inputMode="numeric"
                  className="num"
                  suffix="분"
                  value={String(d.cycle ?? 0)}
                  disabled={off}
                  onChange={(e) => cfg.set('cycle', Number(e.target.value.replace(/\D/g, '') || 0))}
                />
              </Field>
              <Field label="확인 버튼" inline hint="켜면 공지 화면의 확인 버튼을 눌러야 인터넷을 쓸 수 있습니다.">
                <Switch
                  checked={d.autoconfirm}
                  disabled={off}
                  onChange={(v) => cfg.set('autoconfirm', v)}
                  label={d.autoconfirm ? '사용' : '사용 안 함'}
                />
              </Field>
              {d.autoconfirm && (
                <>
                  <Field label="버튼 이름" inline>
                    <TextInput value={d.btnmsg ?? ''} disabled={off} placeholder="확인" onChange={(e) => cfg.set('btnmsg', e.target.value)} />
                  </Field>
                  <Field label="누르기 전 안내" inline>
                    <TextInput
                      value={d.usermsg ?? ''}
                      disabled={off}
                      placeholder="인터넷을 사용하시려면 '확인' 버튼을 눌러주세요."
                      onChange={(e) => cfg.set('usermsg', e.target.value)}
                    />
                  </Field>
                  <Field label="누른 뒤 안내" inline>
                    <TextInput
                      value={d.allowmsg ?? ''}
                      disabled={off}
                      placeholder="지금부터 인터넷을 사용하실 수 있습니다."
                      onChange={(e) => cfg.set('allowmsg', e.target.value)}
                    />
                  </Field>
                </>
              )}
              <Field
                label="허용 목록 주소"
                inline
                hint="공지 페이지가 불러오는 다른 사이트 목록을 돌려주는 주소입니다. 응답은 쉼표로 구분한 호스트 이름·IP 입니다."
              >
                <TextInput
                  value={d.whitelist ?? ''}
                  disabled={off}
                  placeholder="http://example.com/whitelist"
                  onChange={(e) => cfg.set('whitelist', e.target.value.trim())}
                />
              </Field>
            </div>
          </>
        )
      }}
    </ConfigForm>
  )
}

function FreeDevices() {
  const qc = useQueryClient()
  const q = useRpc<FreeDevice[]>(FREE)
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', FREE] })
  const ipText = (r: FreeDevice) => (r.ip.end && r.ip.end !== r.ip.start ? `${r.ip.start} ~ ${r.ip.end}` : r.ip.start)
  const toParam = (d: FreeDraft) => ({ ip: { start: d.start, end: d.end || d.start }, desc: d.desc.trim() })
  return (
    <CrudList<FreeDevice, FreeDraft>
      rows={q.data}
      loading={q.isLoading}
      error={q.error}
      onRetry={() => q.refetch()}
      rowKey={(r) => `${r.ip.start}-${r.ip.end}`}
      itemLabel={(r) => (r.desc ? `${r.desc} (${ipText(r)})` : ipText(r))}
      addLabel="예외 기기 추가"
      columns={[
        { key: 'ip', header: 'IP 주소', sort: (r) => ipToNum(r.ip.start), render: (r) => <span className="cell-main num">{ipText(r)}</span> },
        { key: 'desc', header: '설명', render: (r) => r.desc || <span className="sc-dim">—</span> },
      ]}
      newDraft={() => ({ start: '', end: '', desc: '' })}
      validate={(d) => {
        if (!isValidIPv4(d.start)) return 'IP 주소를 192.168.0.10 같은 형식으로 입력하세요.'
        if (d.end && !isValidIPv4(d.end)) return '범위 끝 주소를 바르게 입력하세요.'
        if (d.end && ipToNum(d.end) < ipToNum(d.start)) return 'IP 주소 범위가 잘못되었습니다. 끝 주소가 시작보다 커야 합니다.'
        return null
      }}
      renderForm={(d, set) => (
        <>
          <Field label="IP 주소" hint="범위가 아니면 끝을 비워 두세요.">
            <div className="sc-pair">
              <TextInput aria-label="시작 IP" className="num" value={d.start} onChange={(e) => set('start', e.target.value.trim())} autoFocus />
              <TextInput aria-label="끝 IP" className="num" placeholder="끝(선택)" value={d.end} onChange={(e) => set('end', e.target.value.trim())} />
            </div>
          </Field>
          <Field label="접속 기기에서 고르기">
            <StationPicker
              pick="ip"
              onPick={(ip, s) => {
                set('start', ip)
                set('end', '')
                if (!d.desc) set('desc', s.info.name?.trim() || '')
              }}
            />
          </Field>
          <Field label="설명" htmlFor="fd-desc">
            <TextInput id="fd-desc" value={d.desc} maxLength={32} onChange={(e) => set('desc', e.target.value)} />
          </Field>
        </>
      )}
      onCreate={async (d) => {
        await rpc('urlredir/freedevice/add', toParam(d))
        await refresh()
      }}
      onDelete={async (rows) => {
        await rpc(
          'urlredir/freedevice/del',
          rows.map((r) => ({ ip: r.ip, desc: r.desc ?? '' })),
        )
        await refresh()
      }}
      empty={<Empty title="예외 기기가 없습니다.">예외 기기 추가를 누르면 그 기기는 공지 연결 없이 바로 인터넷을 씁니다.</Empty>}
    />
  )
}

export default function Url() {
  const max = useFirewallMax()
  return (
    <Page title="사이트 차단" description="기기별로 특정 사이트 접속을 시간대에 맞춰 막거나 허용합니다.">
      <Section title="사이트 접속 제한" description="대상 기기와 사이트 이름, 시간을 정합니다. 줄을 누르면 고칠 수 있습니다." flush>
        <FirewallRules
          types={['url']}
          createType="url"
          max={max.data?.internet}
          addLabel="사이트 규칙 추가"
          emptyTitle="등록된 사이트 접속 제한 규칙이 없습니다."
          emptyBody="사이트 규칙 추가를 누르고 기기와 사이트 이름을 넣으면 그 시간에 해당 사이트가 막힙니다."
        />
      </Section>

      <Section
        title="공지 연결"
        description="집 안 기기가 처음 인터넷에 접속할 때 정한 공지 페이지로 한 번 보냅니다(기존 관리 화면의 '공지/광고')."
      >
        <RedirForm />
      </Section>

      <Section title="공지 연결 예외 기기" description="여기 넣은 기기는 공지 페이지로 넘어가지 않습니다." flush>
        <FreeDevices />
      </Section>
    </Page>
  )
}
