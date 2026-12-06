import { useEffect, useState } from 'react'
import { ActionButton, ConfigForm, Page, useConfig } from '../../components/patterns'
import { Button, Dialog, ErrorNotice, Field, KeyValue, Notice, Section, Segmented, Skeleton, Status, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { useSession, type SessionInfo } from '../../api/session'
import { toast } from '../../components/toast'
import { PasswordInput, inRange, toInt } from './shared'
import { AutoLogins } from './AutoLogins'
import './system.css'

type CaptchaUse = 'disable' | 'always' | 'enable'

interface AdminInfo {
  auth: 'basic' | 'session'
  timeout: number | null
  captcha: { use: CaptchaUse; tolerance: number | null } | null
}

interface AdminEmail {
  smtp: string
  from: string
  to: string
  id: string
  pw: string
}

const captchaOptions: { value: CaptchaUse; label: string }[] = [
  { value: 'disable', label: '사용 안 함' },
  { value: 'enable', label: '로그인 실패 시' },
  { value: 'always', label: '항상' },
]

const KEEPALIVE_MIN = 2

function authErrors(d: AdminInfo): Record<string, string> {
  const e: Record<string, string> = {}
  if (d.auth !== 'session') return e
  if (!inRange(d.timeout, 1, 60)) e.timeout = '1~60 사이의 분을 입력하세요.'
  else if ((d.timeout ?? 0) < KEEPALIVE_MIN) e.timeout = `이 콘솔은 90초마다 로그인을 연장합니다. ${KEEPALIVE_MIN}분 이상으로 두세요.`
  if (d.captcha?.use === 'enable' && !inRange(d.captcha.tolerance, 1, 99)) e.tolerance = '1~99 사이의 횟수를 입력하세요.'
  return e
}

const ID_RE = /^[A-Za-z0-9]+$/
const PW_RE = /^[\x21-\x7e]+$/

function AccountChange() {
  const { logout } = useSession()
  const [open, setOpen] = useState(false)
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [captchaUrl, setCaptchaUrl] = useState<string | null>(null)
  const [captchaErr, setCaptchaErr] = useState<string | null>(null)
  const [captcha, setCaptcha] = useState('')
  const [tried, setTried] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const loadCaptcha = async () => {
    setCaptchaErr(null)
    setCaptcha('')
    try {
      setCaptchaUrl(await rpc<string>('captcha/new'))
    } catch (e) {
      setCaptchaUrl(null)
      setCaptchaErr(describeError(e))
    }
  }

  const errs: Record<string, string> = {}
  if (!id.trim()) errs.id = '새 관리자 아이디를 입력하세요.'
  else if (!ID_RE.test(id.trim())) errs.id = '아이디는 영문과 숫자만 쓸 수 있습니다.'
  if (!pw) errs.pw = '새 비밀번호를 입력하세요.'
  else if (!PW_RE.test(pw)) errs.pw = '비밀번호는 영문, 숫자, 특수문자만 쓸 수 있습니다.'
  if (pw && pw2 !== pw) errs.pw2 = '두 비밀번호가 다릅니다.'
  if (!captcha.trim()) errs.captcha = '그림에 보이는 문자를 입력하세요.'

  const submit = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const r = await rpc('admin/account', { id: id.trim(), pw, captcha: { text: captcha.trim(), url: captchaUrl ?? '' } })
      if (r == null) throw new Error('공유기가 변경을 받아들이지 않았습니다. 보안 문자를 다시 확인하세요.')
      setAsking(false)
      toast('관리자 계정을 바꿨습니다. 새 계정으로 다시 로그인하세요.')
      await logout()
    } catch (e) {
      setAsking(false)
      setFailure(describeError(e))
      loadCaptcha()
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <div className="sys-actions">
        <Button
          tone="primary"
          onClick={() => {
            setOpen(true)
            loadCaptcha()
          }}
        >
          <Icon name="edit" />
          아이디·비밀번호 바꾸기
        </Button>
      </div>
    )

  const show = (k: string) => (tried ? errs[k] : undefined)

  return (
    <form
      className="config-form"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (Object.keys(errs).length === 0) setAsking(true)
      }}
    >
      {failure && <Notice tone="bad" title={failure} />}
      <Field label="새 아이디" inline error={show('id')} hint="영문과 숫자만 쓸 수 있습니다.">
        <TextInput value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="새 비밀번호" inline error={show('pw')} hint="영문, 숫자, 특수문자를 섞어 길게 만드세요.">
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="비밀번호 확인" inline error={show('pw2')}>
        <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="보안 문자" inline error={show('captcha') ?? captchaErr ?? undefined} hint="그림에 보이는 영문 소문자 5글자를 입력하세요.">
        <div className="form-stack">
          <div className="sys-captcha">
            {captchaUrl ? <img src={captchaUrl} alt="보안 문자" width={160} height={48} /> : <Skeleton rows={1} />}
            <Button size="s" type="button" onClick={loadCaptcha}>
              <Icon name="refresh" />새 그림
            </Button>
          </div>
          <TextInput value={captcha} onChange={(e) => setCaptcha(e.target.value)} autoComplete="off" spellCheck={false} aria-label="보안 문자" />
        </div>
      </Field>
      <div className="sys-actions">
        <Button type="button" onClick={() => setOpen(false)}>
          취소
        </Button>
        <Button type="submit" tone="primary">
          바꾸기
        </Button>
      </div>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="관리자 계정을 바꿀까요?"
        tone="danger"
        actions={
          <>
            <Button onClick={() => setAsking(false)}>취소</Button>
            <Button tone="danger" busy={busy} onClick={submit}>
              바꾸고 로그아웃
            </Button>
          </>
        }
      >
        <p>
          새 아이디: <strong className="mono">{id.trim()}</strong>
        </p>
        <p>바꾸는 즉시 지금 로그인이 끝납니다. 새 아이디와 비밀번호로 다시 로그인해야 합니다.</p>
        <p>비밀번호를 잊으면 공유기 뒷면 리셋 버튼으로 공장 초기화하는 수밖에 없습니다. 바꾼 비밀번호를 먼저 적어 두세요.</p>
      </Dialog>
    </form>
  )
}

function AccountStatus() {
  const changed = useRpc<boolean>('admin/changed')
  const isDefault = useRpc<boolean>('default/admin')
  const session = useRpc<SessionInfo>('session/info')
  if (changed.isLoading) return <Skeleton rows={3} />
  if (changed.isError) return <ErrorNotice error={changed.error} onRetry={() => changed.refetch()} />
  const usingDefault = changed.data === false && isDefault.data === true
  return (
    <>
      {usingDefault && (
        <Notice tone="bad" title="공장 기본 관리자 계정을 그대로 쓰고 있습니다">
          누구나 아는 계정이라 같은 네트워크의 기기가 공유기 설정을 바꿀 수 있습니다. 아래에서 바로 바꾸세요.
        </Notice>
      )}
      <KeyValue
        items={[
          {
            k: '관리자 계정',
            v: changed.data ? <Status tone="ok">직접 설정한 계정 사용 중</Status> : <Status tone="warn">기본 계정에서 바꾸지 않음</Status>,
          },
          {
            k: '지금 로그인한 곳',
            v: session.data ? (
              <span className="num">
                {session.data.ip} · {session.data.location === 'lan' ? '내부 네트워크' : '외부'}
              </span>
            ) : (
              '—'
            ),
          },
        ]}
      />
    </>
  )
}

function LoginPolicy() {
  const cfg = useConfig<AdminInfo>('admin/auth', {
    successMessage: '로그인 방식을 저장했습니다.',
    toParams: (d) => {
      const first = Object.values(authErrors(d))[0]
      if (first) throw new Error(first)
      const use = d.captcha?.use ?? 'enable'
      return {
        auth: 'session',
        timeout: d.timeout,
        captcha: { use, tolerance: d.captcha?.tolerance ?? 3 },
      }
    },
  })
  return (
    <ConfigForm
      cfg={cfg}
      confirm={(d, o) => (
        <>
          <p>저장하면 공유기가 로그인 상태를 새로 시작할 수 있어, 이 콘솔도 다시 로그인해야 할 수 있습니다.</p>
          {d.timeout !== o.timeout && (
            <p>
              자동 로그아웃: <span className="num">{o.timeout ?? '—'}</span>분 → <span className="num">{d.timeout}</span>분
            </p>
          )}
          {o.auth === 'basic' && <p>로그인 방식을 기본(HTTP Basic) 방식에서 세션 방식으로 바꿉니다.</p>}
        </>
      )}
    >
      {(d, c) => {
        const errs = authErrors(d)
        if (d.auth === 'basic')
          return (
            <Notice tone="warn" title="공유기가 기본(HTTP Basic) 로그인 방식으로 설정되어 있습니다">
              <p>이 콘솔은 세션 방식에서만 동작합니다. 세션 방식으로 바꾸면 자동 로그아웃과 보안 문자를 설정할 수 있습니다.</p>
              <Button
                size="s"
                className="mt-2"
                type="button"
                onClick={() => c.setDraft({ auth: 'session', timeout: d.timeout ?? 60, captcha: d.captcha ?? { use: 'enable', tolerance: 3 } })}
              >
                세션 방식으로 바꾸기
              </Button>
            </Notice>
          )
        const use = d.captcha?.use ?? 'disable'
        return (
          <>
            <Field label="자동 로그아웃" inline error={errs.timeout} hint="이 시간 동안 아무 조작이 없으면 로그아웃됩니다. 이 콘솔을 열어 두면 계속 연장됩니다.">
              <TextInput
                type="number"
                min={1}
                max={60}
                value={d.timeout ?? ''}
                onChange={(e) => c.set('timeout', e.target.value === '' ? null : toInt(e.target.value))}
                suffix="분"
              />
            </Field>
            <Field label={<Term k="captcha">보안 문자(캡차)</Term>} inline hint="로그인 화면에 그림 문자를 띄워 비밀번호 대입 공격을 막습니다.">
              <Segmented<CaptchaUse>
                label="보안 문자 사용"
                value={use}
                onChange={(v) => c.set('captcha', { use: v, tolerance: d.captcha?.tolerance ?? 3 })}
                options={captchaOptions}
              />
            </Field>
            {use === 'enable' && (
              <Field label="허용 실패 횟수" inline error={errs.tolerance} hint="이 횟수만큼 로그인에 실패하면 그때부터 보안 문자를 묻습니다.">
                <TextInput
                  type="number"
                  min={1}
                  max={99}
                  value={d.captcha?.tolerance ?? ''}
                  onChange={(e) => c.set('captcha', { use, tolerance: e.target.value === '' ? null : toInt(e.target.value) })}
                  suffix="회"
                />
              </Field>
            )}
          </>
        )
      }}
    </ConfigForm>
  )
}

function emailErrors(d: AdminEmail): Record<string, string> {
  const e: Record<string, string> = {}
  const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!d.smtp.trim()) e.smtp = '메일 서버 주소를 입력하세요. 예: smtp.gmail.com'
  else if (!/^[A-Za-z0-9.-]+(:\d+)?$/.test(d.smtp.trim())) e.smtp = '호스트 주소 형식이 아닙니다. 예: smtp.gmail.com'
  if (!mail.test(d.from.trim())) e.from = '보내는 주소를 이메일 형식으로 입력하세요.'
  if (!mail.test(d.to.trim())) e.to = '받는 주소를 이메일 형식으로 입력하세요.'
  if (!d.id.trim()) e.id = '메일 서버 계정을 입력하세요.'
  if (!d.pw) e.pw = '메일 서버 비밀번호를 입력하세요.'
  return e
}

const emailField: Record<string, string> = { from: '보내는 주소', to: '받는 주소', smtp: '메일 서버', id: '계정', pw: '비밀번호' }

function AdminEmailForm() {
  const isSet = useRpc<boolean>('admin/email/is_set')
  const cfg = useConfig<AdminEmail>('admin/email', {
    invalidate: ['admin/email/is_set'],
    successMessage: '관리자 이메일을 저장했습니다.',
    toParams: (d) => {
      const first = Object.values(emailErrors(d))[0]
      if (first) throw new Error(first)
      return { smtp: d.smtp.trim(), from: d.from.trim(), to: d.to.trim(), id: d.id.trim(), pw: d.pw }
    },
  })
  const [touched, setTouched] = useState(false)
  const { query, draft, setDraft } = cfg
  useEffect(() => {
    if (query.data === null && draft === null) setDraft({ smtp: '', from: '', to: '', id: '', pw: '' })
  }, [query.data, draft, setDraft])
  const badField = cfg.saveError && typeof (cfg.saveError as { data?: unknown }).data === 'string' ? emailField[(cfg.saveError as { data: string }).data] : undefined
  return (
    <>
      <KeyValue
        items={[
          {
            k: '상태',
            v: isSet.isLoading ? '확인 중' : isSet.data ? <Status tone="ok">설정됨</Status> : <Status tone="idle">설정 안 됨</Status>,
          },
        ]}
      />
      {badField && <Notice tone="bad" title={`공유기가 ${badField} 값을 받아들이지 않았습니다. 고친 뒤 다시 저장하세요.`} />}
      <ConfigForm cfg={cfg}>
        {(d, c) => {
          if (!d) return <Skeleton rows={5} />
          const errs = emailErrors(d)
          const dirty = c.dirty && touched
          const set = (k: keyof AdminEmail, v: string) => {
            setTouched(true)
            c.set(k, v)
          }
          return (
            <>
              <Field label="메일 서버(SMTP)" inline error={dirty ? errs.smtp : undefined} hint="예: smtp.gmail.com">
                <TextInput value={d.smtp} onChange={(e) => set('smtp', e.target.value)} spellCheck={false} />
              </Field>
              <Field label="보내는 주소" inline error={dirty ? errs.from : undefined}>
                <TextInput type="email" value={d.from} onChange={(e) => set('from', e.target.value)} spellCheck={false} />
              </Field>
              <Field label="받는 주소" inline error={dirty ? errs.to : undefined}>
                <TextInput type="email" value={d.to} onChange={(e) => set('to', e.target.value)} spellCheck={false} />
              </Field>
              <Field label="메일 서버 계정" inline error={dirty ? errs.id : undefined}>
                <TextInput value={d.id} onChange={(e) => set('id', e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Field
                label="메일 서버 비밀번호"
                inline
                error={dirty ? errs.pw : undefined}
                hint="Gmail 은 계정 비밀번호 대신 Google 계정에서 만든 앱 비밀번호를 넣어야 합니다."
              >
                <PasswordInput value={d.pw} onChange={(e) => set('pw', e.target.value)} autoComplete="new-password" />
              </Field>
            </>
          )
        }}
      </ConfigForm>
      {isSet.data && (
        <div className="sys-actions">
          <ActionButton
            label="이메일 설정 지우기"
            tone="danger"
            method="admin/email/clear"
            confirmTitle="관리자 이메일 설정을 지울까요?"
            confirmBody={<p>로그 메일 보고처럼 이메일을 쓰는 기능이 더 이상 메일을 보내지 않습니다.</p>}
            done="관리자 이메일 설정을 지웠습니다."
            onDone={() => {
              isSet.refetch()
              cfg.query.refetch()
            }}
          />
        </div>
      )}
    </>
  )
}

export default function Admin() {
  return (
    <Page title="관리자 계정" description="공유기 설정에 들어오는 관리자 계정과 로그인 규칙, 알림을 받을 이메일을 다룹니다.">
      <Section title="관리자 계정" description="바꾸면 지금 로그인이 끝나고 새 계정으로 다시 로그인해야 합니다.">
        <AccountStatus />
        <AccountChange />
      </Section>
      <Section title="로그인 방식" description={<>로그인 <Term k="session">세션</Term>이 끝나는 시간과 보안 문자 사용 여부를 정합니다.</>}>
        <LoginPolicy />
      </Section>
      <Section title="자동 로그인" description="이 콘솔에 로그인 화면 없이 들어오는 브라우저입니다. 서버에 저장된 관리자 계정으로 대신 로그인합니다.">
        <AutoLogins />
      </Section>
      <Section title="관리자 이메일" description="시스템 로그 보고 같은 알림 메일을 보낼 때 쓰는 메일 계정입니다.">
        <AdminEmailForm />
      </Section>
    </Page>
  )
}
