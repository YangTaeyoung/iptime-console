import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Icon } from '../../components/icons'
import { Button } from '../../components/ui'
import { toast } from '../../components/toast'

/** 기본으로 가려 두고 눈 버튼으로 보이게 하는 비밀 값 입력 */
export function SecretInput({ label = '비밀번호', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label?: string }) {
  const [show, setShow] = useState(false)
  return (
    <span className="input-wrap">
      <input autoComplete="new-password" spellCheck={false} {...props} className="input" type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="input-suffix-btn"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? `${label} 숨기기` : `${label} 보기`}
      >
        <Icon name={show ? 'eye-off' : 'eye'} />
      </button>
    </span>
  )
}

/** 읽기 전용 비밀 값: 기본 가림, 보기·복사 버튼 */
export function SecretText({ value, label }: { value: string; label: string }) {
  const [show, setShow] = useState(false)
  if (!value) return <span className="vu-muted">없음</span>
  return (
    <span className="vu-secret">
      <span className="mono">{show ? value : '•'.repeat(12)}</span>
      <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label={show ? `${label} 숨기기` : `${label} 보기`}>
        <Icon name={show ? 'eye-off' : 'eye'} />
      </button>
      <CopyIcon value={value} label={label} />
    </span>
  )
}

export async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast(`${label}를 복사했습니다.`)
  } catch {
    toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'bad')
  }
}

export function CopyIcon({ value, label }: { value: string; label: string }) {
  return (
    <button type="button" className="icon-btn" onClick={() => copyText(value, label)} aria-label={`${label} 복사`}>
      <Icon name="copy" />
    </button>
  )
}

/** 긴 키 값을 고정폭으로 보여 주고 복사 버튼을 붙인다 */
export function KeyText({ value, label }: { value: string | undefined; label: string }) {
  if (!value) return <span className="vu-muted">없음</span>
  return (
    <span className="vu-key">
      <span className="mono">{value}</span>
      <CopyIcon value={value} label={label} />
    </span>
  )
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 설정 파일 텍스트 + 복사·다운로드. 비밀 값이 들어 있어 기본은 가린다 */
export function ConfBlock({ text, filename, secret = true }: { text: string; filename: string; secret?: boolean }) {
  const [show, setShow] = useState(!secret)
  return (
    <div className="vu-conf">
      <div className="vu-conf-bar">
        <span className="mono">{filename}</span>
        <div className="vu-conf-actions">
          {secret && (
            <Button size="s" tone="ghost" onClick={() => setShow((v) => !v)}>
              <Icon name={show ? 'eye-off' : 'eye'} />
              {show ? '가리기' : '내용 보기'}
            </Button>
          )}
          <Button size="s" onClick={() => copyText(text, '설정 파일')}>
            <Icon name="copy" />
            복사
          </Button>
          <Button size="s" tone="primary" onClick={() => downloadText(filename, text)}>
            <Icon name="down" />
            다운로드
          </Button>
        </div>
      </div>
      <pre className={`vu-conf-text mono ${show ? '' : 'is-masked'}`} aria-hidden={!show}>
        {show ? text : text.replace(/^(PrivateKey|PresharedKey)\s*=.*$/gm, '$1 = ••••••••')}
      </pre>
    </div>
  )
}

/** 경과 초 → "3분 전" */
export function agoLabel(sec: number | undefined | null): string {
  if (sec == null || sec < 0 || !Number.isFinite(sec)) return '연결 기록 없음'
  if (sec < 10) return '방금 전'
  if (sec < 60) return `${Math.floor(sec)}초 전`
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`
  if (sec < 86400 * 30) return `${Math.floor(sec / 86400)}일 전`
  if (sec < 86400 * 365) return `${Math.floor(sec / (86400 * 30))}개월 전`
  return `${Math.floor(sec / (86400 * 365))}년 전`
}

export function useInvalidate() {
  const qc = useQueryClient()
  return (...methods: string[]) => Promise.all(methods.map((m) => qc.invalidateQueries({ queryKey: ['rpc', m] })))
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="vu-muted">{children}</span>
}

export function toInt(v: string, fallback = 0): number {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : fallback
}

export const WG_KEY_RE = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/
