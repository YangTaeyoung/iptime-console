import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useSession } from '../../api/session'
import { describeError, rpc } from '../../api/rpc'
import { Button, Field, Notice, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { BrandMark } from '../../components/BrandMark'
import { MeshHouse } from '../../components/illustrations'
import { Checkbox } from '../../components/ui'
import './login.css'

const ID_KEY = 'iptime-login-id'

function readSavedId() {
  try {
    return localStorage.getItem(ID_KEY) ?? ''
  } catch {
    return ''
  }
}

interface PublicStatus {
  model: string
  wan: boolean | null
  internet: { ok: boolean; ms: number | null; at: string } | null
  mesh: { online: number; total: number } | null
}

/** 로그인 전에도 볼 수 있는 요약. 서버(MCP)가 꺼져 있으면 비어 있다. */
function usePublicStatus() {
  return useQuery({
    queryKey: ['public-status'],
    queryFn: async () => {
      const r = await fetch('/mcp-admin/public', { credentials: 'same-origin' })
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as PublicStatus
    },
    refetchInterval: 15_000,
    retry: false,
  })
}

export default function Login() {
  const { login, state } = useSession()
  const reason = state.status === 'anonymous' ? state.reason : undefined
  const savedId = readSavedId()
  const [id, setId] = useState(savedId)
  const [remember, setRemember] = useState(!!savedId)
  const [auto, setAuto] = useState(false)
  const [caps, setCaps] = useState(false)
  const status = usePublicStatus()
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [captchaUrl, setCaptchaUrl] = useState<string | null>(null)
  const [captcha, setCaptcha] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadCaptcha = async () => {
    try {
      const url = await rpc<string>('captcha/new')
      setCaptchaUrl(url)
      setCaptcha('')
    } catch {
      setCaptchaUrl(null)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(id.trim(), pw, captchaUrl ? captcha.trim() : undefined, auto)
      try {
        if (remember) localStorage.setItem(ID_KEY, id.trim())
        else localStorage.removeItem(ID_KEY)
      } catch {
        /* 저장소를 못 쓰면 기억하지 않는다 */
      }
    } catch (err) {
      const msg = describeError(err)
      setError(msg)
      const needsCaptcha = /captcha|캡차|자동입력/i.test(`${msg} ${JSON.stringify((err as { data?: unknown }).data ?? '')}`)
      if (needsCaptcha || captchaUrl) await loadCaptcha()
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    document.title = '로그인 · ipTIME AX3000M'
  }, [])

  const st = status.data
  const net = st?.internet ?? null
  const netText = !st ? null : st.wan === false ? '인터넷 선 끊김' : net == null ? '확인 중' : net.ok ? `인터넷 정상 · ${Math.round(net.ms ?? 0)} ms` : '인터넷 응답 없음'
  const netTone = !st || net == null ? 'idle' : st.wan === false || !net.ok ? 'bad' : 'ok'

  return (
    <div className="login">
      <div className="login-frame">
        <aside className="login-scope" aria-label="공유기 상태">
          <div className="login-scope-head">
            <BrandMark size={30} />
            <div>
              <p className="login-scope-name">ipTIME AX3000M</p>
              <p className="login-scope-sub">집 네트워크 관리</p>
            </div>
          </div>
          <MeshHouse />
          <dl className="login-readout">
            <div>
              <dt>인터넷</dt>
              <dd>
                <span className={`led led-${netTone}`} aria-hidden />
                {netText ?? '로그인 후 확인'}
              </dd>
            </div>
            <div>
              <dt>메시 공유기</dt>
              <dd>
                <span className={`led led-${!st?.mesh ? 'idle' : st.mesh.online === st.mesh.total ? 'ok' : 'warn'}`} aria-hidden />
                {st?.mesh ? `${st.mesh.online} / ${st.mesh.total}대 연결` : '로그인 후 확인'}
              </dd>
            </div>
          </dl>
        </aside>

        <form className="login-card" onSubmit={submit}>
          <div className="login-head">
            <div className="login-mark">
              <BrandMark size={40} />
            </div>
            <h1>로그인</h1>
            <p>공유기 관리자 계정으로 들어갑니다.</p>
          </div>
          {reason === 'expired' && !error && <Notice tone="info" title="오래 쓰지 않아 로그아웃됐어요">다시 로그인하면 보던 화면으로 돌아갑니다.</Notice>}
          {reason === 'logout' && !error && <Notice tone="ok" title="로그아웃했어요" />}
          {reason === 'unreachable' && !error && (
            <Notice tone="warn" title="공유기가 응답하지 않아요">
              인터넷은 그대로 쓸 수 있지만 공유기 관리 기능이 멈춘 상태입니다. 잠시 뒤 다시 시도하고, 계속되면 공유기 전원을 껐다 켜 주세요.
            </Notice>
          )}
          {error && <Notice tone="bad" title={error} />}
          <Field label="아이디" htmlFor="login-id">
            <TextInput
              id="login-id"
              autoComplete="username"
              value={id}
              onChange={(e) => setId(e.target.value)}
              required
              autoFocus={!savedId}
            />
          </Field>
          <Field label="비밀번호" htmlFor="login-pw" hint={caps ? 'Caps Lock 이 켜져 있습니다.' : undefined}>
            <span className="input-wrap">
              <input
                id="login-pw"
                className="input"
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))}
                onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))}
                required
                autoFocus={!!savedId}
              />
              <button type="button" className="input-suffix-btn" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? '비밀번호 숨기기' : '비밀번호 보기'}>
                <Icon name={showPw ? 'eye-off' : 'eye'} />
              </button>
            </span>
          </Field>
          {captchaUrl && (
            <Field label="자동입력 방지" htmlFor="login-captcha" hint="그림에 보이는 문자를 입력하세요.">
              <div className="captcha">
                <img src={captchaUrl} alt="자동입력 방지 문자" width={160} height={48} />
                <button type="button" className="icon-btn" onClick={loadCaptcha} aria-label="새 그림">
                  <Icon name="refresh" />
                </button>
              </div>
              <TextInput id="login-captcha" value={captcha} onChange={(e) => setCaptcha(e.target.value)} autoComplete="off" required />
            </Field>
          )}
          <div className="login-options">
            <Checkbox checked={auto} onChange={setAuto} label="이 브라우저에서 자동 로그인" />
            {auto ? (
              <p className="login-option-note">다음부터 로그인 화면 없이 바로 들어갑니다. 로그아웃하거나 30일 동안 쓰지 않으면 풀립니다. 가족 공용 기기에서는 켜지 마세요.</p>
            ) : (
              <Checkbox checked={remember} onChange={setRemember} label="아이디만 기억하기" />
            )}
          </div>
          <Button type="submit" tone="primary" busy={busy} className="login-submit">
            로그인
          </Button>
          <p className="login-foot">
            이 화면이 이상하면 공유기 원래 관리 화면으로도 들어갈 수 있습니다.{' '}
            <a href="/ui/" target="_blank" rel="noreferrer">
              기본 관리 화면 <ExternalLink size={12} aria-hidden />
            </a>
          </p>
        </form>
      </div>
    </div>
  )
}
