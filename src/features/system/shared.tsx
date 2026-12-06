import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Button, Checkbox, Dialog, Notice, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'

/** 기본으로 가려 두고 눈 버튼으로 보이게 하는 비밀번호 입력 */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false)
  return (
    <span className="input-wrap">
      <input {...props} className="input" type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="input-suffix-btn"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
      >
        <Icon name={show ? 'eye-off' : 'eye'} />
      </button>
    </span>
  )
}

/**
 * 되돌리기 어려운 동작용 확인 대화상자.
 * phrase 가 있으면 그 글자를 그대로 입력해야, ack 가 있으면 그 문장에 체크해야 실행 버튼이 켜진다.
 */
export function StrongConfirm({
  open,
  onClose,
  onConfirm,
  title,
  children,
  actionLabel,
  phrase,
  ack,
  busy,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: ReactNode
  children: ReactNode
  actionLabel: string
  phrase?: string
  ack?: ReactNode
  busy?: boolean
}) {
  const [typed, setTyped] = useState('')
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    if (open) {
      setTyped('')
      setChecked(false)
    }
  }, [open])
  const ready = (!phrase || typed.trim() === phrase) && (!ack || checked)
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      tone="danger"
      actions={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button tone="danger" busy={busy} disabled={!ready} onClick={onConfirm}>
            {actionLabel}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {children}
        {ack && <Checkbox checked={checked} onChange={setChecked} label={ack} />}
        {phrase && (
          <label className="sys-phrase">
            <span>
              계속하려면 <strong className="mono">{phrase}</strong> 를 그대로 입력하세요.
            </span>
            <TextInput value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-label="확인 문구" />
          </label>
        )}
      </div>
    </Dialog>
  )
}

/** 지정한 초만큼 세고 나서 다시 접속하도록 안내한다 */
export function RestartWait({ seconds, title, children }: { seconds: number; title: ReactNode; children?: ReactNode }) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    const started = Date.now()
    const id = window.setInterval(() => {
      const l = Math.max(0, seconds - Math.floor((Date.now() - started) / 1000))
      setLeft(l)
      if (l === 0) window.clearInterval(id)
    }, 1000)
    return () => window.clearInterval(id)
  }, [seconds])
  return (
    <Notice tone="warn" title={title}>
      {children}
      {left > 0 ? (
        <p>
          약 <span className="num">{left}</span>초 뒤에 다시 접속할 수 있습니다. 이 창을 닫지 말고 기다리세요.
        </p>
      ) : (
        <p>
          <Button size="s" tone="primary" className="mt-2" onClick={() => window.location.reload()}>
            <Icon name="refresh" />
            다시 접속
          </Button>
        </p>
      )}
    </Notice>
  )
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** yyyyMMdd_HHmmss (브라우저 현지 시각) */
export function fileStamp(d = new Date()): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
}

export function downloadBase64(filename: string, base64: string, mime = 'application/octet-stream') {
  const bin = atob(base64.trim())
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** 공유기 펌웨어 버전 표기("16.016") → 사람이 읽는 표기("16.01.6") */
export function displayVersion(v: string | null | undefined): string {
  if (!v) return '—'
  const [major, minor] = v.split('.')
  if (!minor || minor.length < 3) return v
  return `${major}.${minor.slice(0, 2)}.${minor.slice(2)}`
}

export function toInt(v: string): number {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

export function inRange(n: number | null | undefined, min: number, max: number): boolean {
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
}

export const hourOptions = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${pad2(h)}시` }))
export const minuteOptions = Array.from({ length: 60 }, (_, m) => ({ value: m, label: `${pad2(m)}분` }))

/** 파일 선택 버튼 + 고른 파일 이름 */
export function FilePick({
  accept,
  file,
  onPick,
  label = '파일 선택',
}: {
  accept?: string
  file: File | null
  onPick: (f: File | null) => void
  label?: string
}) {
  return (
    <span className="sys-file">
      <label className="btn btn-secondary btn-m">
        <input
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            onPick(e.target.files?.[0] ?? null)
            e.target.value = ''
          }}
        />
        {label}
      </label>
      <span className={file ? 'sys-file-name mono' : 'sys-file-name is-empty'}>{file ? file.name : '선택한 파일 없음'}</span>
    </span>
  )
}
