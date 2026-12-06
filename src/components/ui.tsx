import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { describeError } from '../api/rpc'
import { Icon } from './icons'
import { EmptyNetwork } from './illustrations'

type Tone = 'primary' | 'secondary' | 'danger' | 'ghost'

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean; size?: 's' | 'm' }
>(function Button({ tone = 'secondary', busy, size = 'm', className = '', children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={`btn btn-${tone} btn-${size} ${busy ? 'is-busy' : ''} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  )
})

export function Field({
  label,
  hint,
  error,
  children,
  inline,
  htmlFor,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: ReactNode
  inline?: boolean
  htmlFor?: string
}) {
  return (
    <div className={`field ${inline ? 'field-inline' : ''} ${error ? 'has-error' : ''}`}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="field-control">
        {children}
        {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
      </div>
    </div>
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { suffix?: ReactNode }>(
  function TextInput({ className = '', suffix, ...rest }, ref) {
    if (suffix)
      return (
        <span className={`input-wrap ${className}`}>
          <input ref={ref} className="input" {...rest} />
          <span className="input-suffix">{suffix}</span>
        </span>
      )
    return <input ref={ref} className={`input ${className}`} {...rest} />
  },
)

export function Select({
  options,
  className = '',
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string | number; label: ReactNode }[] }) {
  return (
    <span className={`select-wrap ${className}`}>
      <select className="select" {...rest}>
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>
            {o.label as string}
          </option>
        ))}
      </select>
      <Icon name="chevron" className="select-chevron" />
    </span>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
  disabled?: boolean
  id?: string
}) {
  const autoId = useId()
  const sid = id ?? autoId
  return (
    <span className="switch-wrap">
      <button
        id={sid}
        type="button"
        role="switch"
        aria-checked={checked}
        className="switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-knob" />
      </button>
      {label !== undefined && (
        <label htmlFor={sid} className="switch-label">
          {label}
        </label>
      )}
    </span>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  disabled?: boolean
}) {
  return (
    <label className={`check ${disabled ? 'is-disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="check-box" aria-hidden>
        <Icon name="check" />
      </span>
      <span>{label}</span>
    </label>
  )
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  label: string
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'is-on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Section({
  title,
  description,
  actions,
  children,
  flush,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  flush?: boolean
}) {
  return (
    <section className={`section ${flush ? 'section-flush' : ''}`}>
      {(title || actions) && (
        <header className="section-head">
          <div>
            {title && <h2 className="section-title">{title}</h2>}
            {description && <p className="section-desc">{description}</p>}
          </div>
          {actions && <div className="section-actions">{actions}</div>}
        </header>
      )}
      <div className="section-body">{children}</div>
    </section>
  )
}

export function Notice({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; title?: ReactNode; children?: ReactNode }) {
  const icon = tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'alert'
  return (
    <div className={`notice notice-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={icon} className="notice-icon" />
      <div>
        {title && <p className="notice-title">{title}</p>}
        {children && <div className="notice-body">{children}</div>}
      </div>
    </div>
  )
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Notice tone="bad" title="불러오지 못했습니다">
      <p>{describeError(error)}</p>
      {onRetry && (
        <Button size="s" onClick={onRetry} className="mt-2">
          다시 시도
        </Button>
      )}
    </Notice>
  )
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="불러오는 중">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ width: `${88 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  )
}

export function Empty({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <EmptyNetwork />
      <p className="empty-title">{title}</p>
      {children && <p className="empty-body">{children}</p>}
      {action}
    </div>
  )
}

export type StatusTone = 'ok' | 'warn' | 'bad' | 'idle' | 'info'

export function Status({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span className={`status status-${tone}`}>
      <span className="status-mark" aria-hidden />
      {children}
    </span>
  )
}

export function Tag({ children, tone }: { children: ReactNode; tone?: 'blue' | 'red' | 'yellow' | 'green' }) {
  return <span className={`tag ${tone ? `tag-${tone}` : ''}`}>{children}</span>
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
  tone,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  actions: ReactNode
  tone?: 'danger'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={`dialog ${tone === 'danger' ? 'dialog-danger' : ''}`} onClose={onClose} onCancel={onClose}>
      <h2 className="dialog-title">{title}</h2>
      <div className="dialog-body">{children}</div>
      <div className="dialog-actions">{actions}</div>
    </dialog>
  )
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="drawer" onClose={onClose} onCancel={onClose}>
      <header className="drawer-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
          <Icon name="close" />
        </button>
      </header>
      <div className="drawer-body">{children}</div>
      {footer && <footer className="drawer-foot">{footer}</footer>}
    </dialog>
  )
}

export function KeyValue({ items }: { items: { k: ReactNode; v: ReactNode }[] }) {
  return (
    <dl className="kv-list">
      {items.map((it, i) => (
        <div key={i} className="kv-row">
          <dt>{it.k}</dt>
          <dd>{it.v}</dd>
        </div>
      ))}
    </dl>
  )
}
