import { useEffect, useState } from 'react'
import { Icon } from './icons'

type Tone = 'ok' | 'bad'
interface Item {
  id: number
  text: string
  tone: Tone
}

let seq = 0
const listeners = new Set<(items: Item[]) => void>()
let items: Item[] = []

function emit() {
  listeners.forEach((l) => l(items))
}

export function toast(text: string, tone: Tone = 'ok') {
  const id = ++seq
  items = [...items, { id, text, tone }].slice(-3)
  emit()
  window.setTimeout(() => {
    items = items.filter((i) => i.id !== id)
    emit()
  }, tone === 'bad' ? 7000 : 3200)
}

export function Toaster() {
  const [list, setList] = useState<Item[]>(items)
  useEffect(() => {
    listeners.add(setList)
    return () => {
      listeners.delete(setList)
    }
  }, [])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <Icon name={t.tone === 'ok' ? 'check' : 'alert'} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
