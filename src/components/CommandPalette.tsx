import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, CornerDownLeft, Search } from 'lucide-react'
import { allPages, groups } from '../nav'
import { glossary, type GlossaryEntry } from '../lib/glossary'
import { useDeviceLabels } from '../lib/devices'
import { useStationList } from '../features/status/shared'
import { NavIcon, type IconSpec } from './NavIcon'
import { Pictogram, guessKind } from './Pictogram'

/** 탭으로 들어간 하위 화면 */
const SUB: { label: string; path: string; parent: string; keywords?: string }[] = [
  { label: 'DNS', path: '/internet/wan?tab=dns', parent: '인터넷 연결' },
  { label: 'MAC 필터', path: '/wireless?tab=mac', parent: '무선 네트워크', keywords: '무선 차단 허용' },
  { label: 'WPS', path: '/wireless?tab=wps', parent: '무선 네트워크' },
  { label: '멀티 브리지', path: '/wireless?tab=bridge', parent: '무선 네트워크', keywords: '중계' },
  { label: 'DMZ · Twin IP', path: '/routing/portforward?tab=dmz', parent: '외부 접속 열기' },
  { label: 'NAT · UPnP', path: '/routing/portforward?tab=nat', parent: '외부 접속 열기' },
  { label: '포트포워드', path: '/routing/portforward', parent: '외부 접속 열기', keywords: '포트 열기' },
  { label: '기록 · 알림 설정', path: '/logs?tab=settings', parent: '시스템 로그', keywords: '로그 메일 연결 이력 수집' },
  { label: '관리자 계정', path: '/system/admin', parent: '관리 접속', keywords: '비밀번호 아이디' },
  { label: '원격 관리', path: '/system/admin?tab=remote', parent: '관리 접속', keywords: 'https 외부 관리' },
  { label: '접근 제한', path: '/system/admin?tab=limit', parent: '관리 접속', keywords: '관리 접근' },
  { label: '사용자 계정', path: '/usb/services?tab=users', parent: '파일 공유', keywords: 'samba ftp 계정' },
  { label: '시간 · LED', path: '/system/advanced', parent: '고급 설정', keywords: 'ntp 시간대 공유기 이름' },
  { label: 'SNMP · TR-069', path: '/system/advanced?tab=snmp', parent: '고급 설정' },
  { label: '가상 MAC', path: '/system/advanced?tab=macvlan', parent: '고급 설정' },
  { label: '가족용 간단 화면', path: '/home', parent: '와이파이 QR · 인터넷 상태', keywords: 'qr 손님 와이파이 비밀번호' },
]

type Item =
  | { kind: 'page'; key: string; label: string; sub: string; path: string; icon: IconSpec; hay: string }
  | { kind: 'device'; key: string; label: string; sub: string; path: string; picto: ReturnType<typeof guessKind>; hay: string }
  | { kind: 'term'; key: string; label: string; sub: string; body: string; hay: string }

const norm = (s: string) => s.toLowerCase().replace(/[\s·()]/g, '')

function score(hay: string, q: string) {
  const i = hay.indexOf(q)
  return i < 0 ? -1 : i === 0 ? 3 : 1
}

export function useCommandPaletteHotkey(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
}

/** 메뉴·하위 화면·접속 기기·용어를 한 칸에서 찾는다. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [termOpen, setTermOpen] = useState<string | null>(null)
  const navigate = useNavigate()
  const stations = useStationList(open ? 30_000 : false)
  const { label } = useDeviceLabels()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      setQ('')
      setActive(0)
      setTermOpen(null)
      requestAnimationFrame(() => input.current?.focus())
    }
    if (!open && d.open) d.close()
  }, [open])

  const index = useMemo<Item[]>(() => {
    const out: Item[] = []
    for (const p of allPages) {
      if (p.hidden) continue
      out.push({ kind: 'page', key: p.path, label: p.label, sub: p.group.label, path: p.path, icon: p.icon, hay: norm(`${p.label} ${p.group.label}`) })
    }
    for (const s of SUB) {
      const parent = allPages.find((p) => p.label === s.parent)
      out.push({
        kind: 'page',
        key: s.path,
        label: s.label,
        sub: s.parent,
        path: s.path,
        icon: parent?.icon ?? groups[0].icon,
        hay: norm(`${s.label} ${s.parent} ${s.keywords ?? ''}`),
      })
    }
    for (const st of stations.data ?? []) {
      const rn = st.info.name?.trim() || st.info.product_name?.trim() || null
      const l = label(st.mac, rn)
      out.push({
        kind: 'device',
        key: st.mac,
        label: l.name,
        sub: [st.info.ip, l.alias && l.routerName ? l.routerName : l.vendor].filter(Boolean).join(' · '),
        path: `/devices/${st.mac.toUpperCase()}`,
        picto: guessKind(l.alias ?? st.info.name, st.info.product_name),
        hay: norm(`${l.name} ${l.routerName ?? ''} ${l.vendor ?? ''} ${st.info.ip} ${st.mac}`),
      })
    }
    for (const [k, g] of Object.entries(glossary) as [string, GlossaryEntry][]) {
      out.push({ kind: 'term', key: k, label: g.term, sub: g.full ?? '용어', body: g.body, hay: norm(`${g.term} ${g.full ?? ''}`) })
    }
    return out
  }, [stations.data, label])

  const nq = norm(q)
  const results = useMemo(() => {
    if (!nq) return index.filter((i) => i.kind === 'page').slice(0, 9)
    return index
      .map((i) => ({ i, s: score(i.hay, nq) + (i.kind === 'page' ? 0.5 : i.kind === 'device' ? 0.3 : 0) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 12)
      .map((x) => x.i)
  }, [index, nq])

  useEffect(() => setActive(0), [nq])

  const choose = (it: Item | undefined) => {
    if (!it) return
    if (it.kind === 'term') {
      setTermOpen((k) => (k === it.key ? null : it.key))
      return
    }
    onClose()
    navigate(it.path)
  }

  const groupsOf = (['page', 'device', 'term'] as const).map((k) => ({ k, items: results.filter((r) => r.kind === k) })).filter((g) => g.items.length)
  const heading = { page: '메뉴', device: '기기', term: '용어' }

  return (
    <dialog
      ref={ref}
      className="cmdk"
      onClose={onClose}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      aria-label="빠른 검색"
    >
      <div className="cmdk-field">
        <Search size={18} aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="메뉴, 기기 이름·IP, 용어 검색"
          aria-label="검색어"
          aria-controls="cmdk-list"
          aria-activedescendant={results[active] ? `cmdk-${results[active].kind}-${results[active].key}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(results.length - 1, a + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(0, a - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              choose(results[active])
            }
          }}
        />
        <kbd>esc</kbd>
      </div>
      <div className="cmdk-list" id="cmdk-list" role="listbox">
        {results.length === 0 && <p className="cmdk-empty">'{q}' 에 맞는 결과가 없습니다.</p>}
        {groupsOf.map((g) => (
          <div key={g.k} className="cmdk-group">
            <p className="cmdk-heading">{heading[g.k]}</p>
            {g.items.map((it) => {
              const i = results.indexOf(it)
              return (
                <div key={`${it.kind}-${it.key}`}>
                  <button
                    type="button"
                    id={`cmdk-${it.kind}-${it.key}`}
                    role="option"
                    aria-selected={i === active}
                    className="cmdk-item"
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(it)}
                  >
                    <span className="cmdk-icon" aria-hidden>
                      {it.kind === 'page' ? (
                        <NavIcon icon={it.icon} size={16} mono />
                      ) : it.kind === 'device' ? (
                        <Pictogram kind={it.picto} size={18} />
                      ) : (
                        <BookOpen size={16} />
                      )}
                    </span>
                    <span className="cmdk-label">{it.label}</span>
                    <span className="cmdk-sub">{it.sub}</span>
                    {i === active && <CornerDownLeft className="cmdk-enter" size={14} aria-hidden />}
                  </button>
                  {it.kind === 'term' && termOpen === it.key && <p className="cmdk-term">{it.body}</p>}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </dialog>
  )
}
