import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { glossary, type GlossaryKey } from '../lib/glossary'

/**
 * 용어에 점선 밑줄을 긋고, 마우스를 올리거나 누르거나 포커스하면 쉬운 설명을 띄운다.
 * children 이 없으면 사전의 정식 이름을 보여준다.
 */
export function Term({ k, children }: { k: GlossaryKey; children?: ReactNode }) {
  const entry = glossary[k]
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null)

  const place = useCallback(() => {
    const b = btn.current?.getBoundingClientRect()
    const t = tip.current
    if (!b || !t) return
    const w = t.offsetWidth
    const h = t.offsetHeight
    const margin = 8
    const left = Math.min(Math.max(margin, b.left + b.width / 2 - w / 2), window.innerWidth - w - margin)
    const above = b.bottom + h + margin > window.innerHeight && b.top - h - margin > 0
    setPos({ top: above ? b.top - h - 6 : b.bottom + 6, left, above })
  }, [])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      if (e instanceof MouseEvent && (btn.current?.contains(e.target as Node) || tip.current?.contains(e.target as Node))) return
      setOpen(false)
      setPinned(false)
    }
    const reflow = () => place()
    document.addEventListener('keydown', close)
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', reflow, true)
    window.addEventListener('resize', reflow)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', reflow, true)
      window.removeEventListener('resize', reflow)
    }
  }, [open, place])

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="term"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => !pinned && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setPinned((p) => !p)
          setOpen(true)
        }}
      >
        {children ?? entry.term}
      </button>
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className={`term-tip ${pos?.above ? 'is-above' : ''}`}
            style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}
          >
            <p className="term-tip-head">
              <b>{entry.term}</b>
              {'full' in entry && entry.full && <span>{entry.full}</span>}
            </p>
            <p className="term-tip-body">{entry.body}</p>
          </div>,
          document.body,
        )}
    </>
  )
}
