import { Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ExternalLink, House, LogOut, Menu, Monitor, Moon, Search, Sun, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CommandPalette, useCommandPaletteHotkey } from './CommandPalette'
import { groups, groupOf, pageAt } from '../nav'
import { useSession } from '../api/session'
import { useRpc } from '../api/hooks'
import type { InterfaceInfo } from '../api/types'
import { nodeOnline, type MeshTopology } from '../lib/mesh'
import { useTheme, type ThemeChoice } from '../lib/theme'
import { NavIcon } from './NavIcon'
import { BrandMark } from './BrandMark'
import { Skeleton } from './ui'

interface ProductInfo {
  name: string
  version: string
}

type Led = 'ok' | 'warn' | 'bad' | 'idle'

function useLinkLeds() {
  const wan = useRpc<InterfaceInfo>('network/interface/wan1/info', undefined, { refetchInterval: 15_000 })
  const mesh = useRpc<MeshTopology>('easymesh/show/agent', undefined, { refetchInterval: 30_000, retry: false })
  const wanLed: Led = !wan.data ? 'idle' : wan.data.link && wan.data.status === 'up' ? 'ok' : 'bad'
  const agents = mesh.data?.agent ?? []
  const online = agents.filter(nodeOnline).length
  const meshLed: Led = !mesh.data ? 'idle' : online === agents.length ? 'ok' : online === 0 && agents.length ? 'bad' : 'warn'
  return {
    wan: { led: wanLed, text: !wan.data ? '확인 중' : wanLed === 'ok' ? '연결됨' : '끊김' },
    mesh: { led: meshLed, text: !mesh.data ? '확인 중' : agents.length ? `${online + 1}/${agents.length + 1}대` : '단독' },
  }
}

const THEMES: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: 'system', label: '시스템 설정 따름', Icon: Monitor },
  { value: 'light', label: '밝은 화면', Icon: Sun },
  { value: 'dark', label: '어두운 화면', Icon: Moon },
]

export function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation()
  const nav = useNavigate()
  const current = groupOf(loc.pathname)
  const page = pageAt(loc.pathname)
  const [open, setOpen] = useState<string | undefined>(current?.id)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [theme, setTheme] = useTheme()
  const { logout } = useSession()
  const product = useRpc<ProductInfo>('product/info', undefined, { staleTime: Infinity })
  const leds = useLinkLeds()
  const [searching, setSearching] = useState(false)
  const openSearch = useCallback(() => setSearching(true), [])
  useCommandPaletteHotkey(openSearch)
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  const model = product.data?.name ?? 'ipTIME AX3000M'

  useEffect(() => {
    document.title = page ? `${page.label} · ${model}` : model
  }, [page, model])

  useEffect(() => {
    setOpen(current?.id)
    setMobileOpen(false)
  }, [current?.id, loc.pathname])

  return (
    <div className={`shell ${mobileOpen ? 'is-nav-open' : ''}`}>
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label={mobileOpen ? '메뉴 닫기' : '메뉴 열기'} onClick={() => setMobileOpen((v) => !v)}>
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <span className="topbar-title">
          {page && <NavIcon icon={page.icon} size={18} />}
          {page?.label ?? model}
        </span>
        <button type="button" className="icon-btn" aria-label="검색" onClick={openSearch}>
          <Search size={19} />
        </button>
        <span className={`led led-${leds.wan.led}`} title={`인터넷 ${leds.wan.text}`} />
      </header>
      <nav className="rail" aria-label="주 메뉴">
        <div className="rail-brand">
          <BrandMark size={32} />
          <div className="rail-brand-text">
            <p className="rail-name">{model}</p>
            <p className="rail-model">{product.data ? `펌웨어 ${product.data.version}` : ' '}</p>
          </div>
        </div>
        <dl className="rail-status">
          <div>
            <dt>인터넷</dt>
            <dd>
              <span className={`led led-${leds.wan.led}`} aria-hidden />
              {leds.wan.text}
            </dd>
          </div>
          <div>
            <dt>메시</dt>
            <dd>
              <span className={`led led-${leds.mesh.led}`} aria-hidden />
              {leds.mesh.text}
            </dd>
          </div>
        </dl>
        <button type="button" className="rail-search" onClick={openSearch}>
          <Search size={15} aria-hidden />
          <span>메뉴 · 기기 검색</span>
          <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <ul className="rail-groups">
          {groups.map((g) => {
            const isCurrent = current?.id === g.id
            const isOpen = open === g.id
            const G = g.icon
            return (
              <li
                key={g.id}
                className={`rail-group ${isCurrent ? 'is-current' : ''} ${isOpen ? 'is-open' : ''}`}
                style={{ ['--group' as string]: g.color }}
              >
                <button
                  type="button"
                  className="rail-group-btn"
                  aria-expanded={isOpen}
                  onClick={() => {
                    if (isOpen && !isCurrent) setOpen(undefined)
                    else if (!isOpen) {
                      setOpen(g.id)
                      if (!isCurrent) nav(g.pages[0].path)
                    }
                  }}
                >
                  <G className="rail-group-icon" size={18} strokeWidth={1.75} aria-hidden />
                  <span className="rail-group-label">{g.label}</span>
                  <ChevronDown className="rail-chevron" size={16} aria-hidden />
                </button>
                {isOpen && (
                  <ul className="rail-pages">
                    {g.pages
                      .filter((p) => !p.hidden)
                      .map((p) => (
                        <li key={p.path}>
                          <NavLink to={p.path} end className="rail-link">
                            <NavIcon icon={p.icon} size={16} mono />
                            <span>{p.label}</span>
                          </NavLink>
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        <div className="rail-foot">
          <div className="theme-switch" role="radiogroup" aria-label="화면 테마">
            {THEMES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                aria-label={label}
                title={label}
                className="theme-opt"
                onClick={() => setTheme(value)}
              >
                <Icon size={15} aria-hidden />
              </button>
            ))}
          </div>
          <Link className="rail-foot-link" to="/home">
            <House size={16} aria-hidden />
            가족용 간단 화면
          </Link>
          <a className="rail-foot-link" href="/ui/" target="_blank" rel="noreferrer">
            <ExternalLink size={16} aria-hidden />
            기본 관리 화면
          </a>
          <button type="button" className="rail-foot-link" onClick={() => logout()}>
            <LogOut size={16} aria-hidden />
            로그아웃
          </button>
        </div>
      </nav>
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
      <button type="button" className="scrim" aria-label="메뉴 닫기" tabIndex={-1} onClick={() => setMobileOpen(false)} />
      <main className="main" style={{ ['--group' as string]: current?.color ?? 'var(--blue)' }}>
        <Suspense
          fallback={
            <div className="page">
              <Skeleton rows={8} />
            </div>
          }
        >
          {children}
        </Suspense>
      </main>
    </div>
  )
}
