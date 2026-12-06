import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useRpc } from '../../api/hooks'
import { admin } from '../../api/admin'
import type { InterfaceInfo, Station } from '../../api/types'
import { Skeleton } from '../../components/ui'
import { Icon } from '../../components/icons'
import { WifiPasswordRow, WifiQr, type WifiNetwork } from '../../components/WifiQr'
import { formatBytes } from '../../lib/format'
import { nodeOnline, type MeshNode, type MeshTopology } from '../../lib/mesh'
import { applyTheme, readTheme } from '../../lib/theme'
import { useMeshConfig, type BssShow } from '../wireless/shared'
import './home.css'

interface Wifi extends WifiNetwork {
  key: string
  guest: boolean
  internetOnly: boolean
  band?: string
}

interface UsageToday {
  days: { date: string; wanDown: number; wanUp: number }[]
}

const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })

export default function Home() {
  useEffect(() => {
    applyTheme(readTheme())
  }, [])

  return (
    <div className="home">
      <header className="home-bar">
        <span className="home-model">ipTIME AX3000M</span>
        <Link to="/" className="home-admin-link">
          관리 화면으로
          <Icon name="chevron-right" />
        </Link>
      </header>
      <main className="home-main">
        <InternetCard />
        <div className="home-pair">
          <DevicesCard />
          <UsageCard />
        </div>
        <WifiSection />
        <MeshSection />
      </main>
    </div>
  )
}

/* ---------- 인터넷 상태 ---------- */

function InternetCard() {
  const wan = useRpc<InterfaceInfo>('network/interface/wan1/info', undefined, { refetchInterval: 15_000 })
  const up = wan.data ? wan.data.link && wan.data.status === 'up' : undefined

  let tone: 'ok' | 'bad' | 'idle' = 'idle'
  let title = '확인하는 중이에요'
  let body = '잠시만 기다려 주세요.'
  if (up === true) {
    tone = 'ok'
    title = '인터넷 정상'
    body = '집 인터넷이 잘 연결되어 있어요.'
  } else if (up === false) {
    tone = 'bad'
    title = '인터넷 끊김'
    body = '공유기까지 인터넷이 들어오지 않고 있어요. 모뎀(통신사 장비)의 전원과 공유기 뒤쪽 인터넷 선을 확인해 주세요.'
  } else if (wan.isError) {
    title = '상태를 확인하지 못했어요'
    body = '공유기와 연락이 잠시 닿지 않아요. 조금 뒤 다시 열어 주세요.'
  }

  return (
    <section className={`home-card home-internet is-${tone}`} aria-live="polite">
      <span className="home-internet-mark" aria-hidden />
      <div>
        <h1 className="home-internet-title">{title}</h1>
        <p className="home-internet-body">{body}</p>
      </div>
    </section>
  )
}

/* ---------- 연결된 기기 수 ---------- */

function DevicesCard() {
  const q = useRpc<Station[]>('network/interface/lan/stations', undefined, { refetchInterval: 30_000 })
  return (
    <section className="home-card home-stat">
      <h2 className="home-stat-label">지금 연결된 기기</h2>
      {q.data ? (
        <p className="home-stat-value">
          <span className="home-num">{q.data.length}</span>
          <span className="home-unit">대</span>
        </p>
      ) : q.isError ? (
        <p className="home-stat-note">지금은 확인할 수 없어요.</p>
      ) : (
        <Skeleton rows={1} />
      )}
      <p className="home-stat-note">휴대폰, 컴퓨터, TV처럼 집 인터넷을 쓰고 있는 기기 수예요.</p>
    </section>
  )
}

/* ---------- 오늘 사용량 ---------- */

function UsageCard() {
  const today = kstDay.format(new Date())
  const q = useQuery({
    queryKey: ['usage', today, today],
    queryFn: () => admin<UsageToday>(`/usage?from=${today}&to=${today}`),
    refetchInterval: 300_000,
    retry: false,
  })
  if (q.isError || (q.data && !Array.isArray(q.data.days))) return null
  const down = q.data?.days.reduce((s, d) => s + (d.wanDown ?? 0), 0)
  const up = q.data?.days.reduce((s, d) => s + (d.wanUp ?? 0), 0)
  const [total, unit] = formatBytes((down ?? 0) + (up ?? 0)).split(' ')

  return (
    <section className="home-card home-stat">
      <h2 className="home-stat-label">오늘 인터넷 사용량</h2>
      {q.data ? (
        <>
          <p className="home-stat-value">
            <span className="home-num">{total}</span>
            <span className="home-unit">{unit}</span>
          </p>
          <p className="home-stat-note">
            다운로드 <span className="home-mono">{formatBytes(down)}</span> · 업로드 <span className="home-mono">{formatBytes(up)}</span>
          </p>
        </>
      ) : (
        <Skeleton rows={1} />
      )}
    </section>
  )
}

/* ---------- 와이파이 ---------- */

const bandHint: Record<string, string> = {
  '2g': '벽 너머 먼 곳까지 잘 닿아요',
  '5g': '가까운 곳에서 더 빨라요',
  '5g2': '가까운 곳에서 더 빨라요',
  '6g': '최신 기기에서 가장 빨라요',
  '6g2': '최신 기기에서 가장 빨라요',
}

function useWifiList(): { list: Wifi[] | undefined; error: boolean } {
  const mesh = useMeshConfig()
  const meshOn = mesh.data ? !!mesh.data.global?.enable : mesh.isError ? false : undefined
  const bss = useRpc<BssShow[]>('wireless/bss/show', undefined, { enabled: meshOn === false })

  const list = useMemo(() => {
    const out: Wifi[] = []
    const add = (w: Wifi) => {
      if (!w.ssid || out.some((o) => o.ssid === w.ssid && o.password === w.password && o.authenc === w.authenc)) return
      out.push(w)
    }
    if (meshOn === true && mesh.data) {
      for (const w of mesh.data.wifi_all ?? []) {
        if (w.type === 'guest' && !w.enable) continue
        add({ key: `all-${w.type}`, ssid: w.ssid, password: w.password, authenc: w.authenc, hidden: w.hide, guest: w.type === 'guest', internetOnly: w.access === 'internet' })
      }
      for (const b of mesh.data.wifi_band ?? []) {
        if (!b.enable || !b.separated) continue
        for (const w of b.bss) {
          if (w.type === 'guest' && !w.enable) continue
          add({ key: `${b.band}-${w.type}`, ssid: w.ssid, password: w.password, authenc: w.authenc, hidden: w.hide, guest: w.type === 'guest', internetOnly: w.access === 'internet', band: b.band })
        }
      }
      return out
    }
    if (meshOn === false && bss.data) {
      for (const b of bss.data) {
        if (!b.enable) continue
        const band = b.bss.split('.')[0]
        add({ key: b.bss, ssid: b.ssid, password: b.password, authenc: b.authenc, hidden: b.hide, guest: !b.bss.endsWith('.1'), internetOnly: b.access === 'internet', band })
      }
      return out.sort((a, b) => Number(a.guest) - Number(b.guest))
    }
    return undefined
  }, [meshOn, mesh.data, bss.data])

  return { list, error: (meshOn === false && bss.isError) || (mesh.isError && bss.isError) }
}

function WifiSection() {
  const { list, error } = useWifiList()
  const mains = list?.filter((w) => !w.guest).length ?? 0

  return (
    <section className="home-section">
      <h2 className="home-section-title">와이파이 연결하기</h2>
      <p className="home-section-desc">휴대폰 카메라로 QR 코드를 비추면 비밀번호를 입력하지 않아도 바로 연결돼요.</p>
      {error ? (
        <p className="home-card home-quiet">와이파이 정보를 지금은 불러올 수 없어요.</p>
      ) : !list ? (
        <div className="home-card">
          <Skeleton rows={4} />
        </div>
      ) : list.length === 0 ? (
        <p className="home-card home-quiet">켜져 있는 와이파이가 없어요.</p>
      ) : (
        <div className="home-wifi-grid">
          {list.map((w) => (
            <article key={w.key} className="home-card home-wifi">
              <WifiQr network={w} size={220} />
              <div className="home-wifi-info">
                <p className="home-wifi-kind">{w.guest ? '손님용 와이파이' : '우리집 와이파이'}</p>
                <h3 className="home-wifi-name">{w.ssid}</h3>
                {w.guest && w.internetOnly && <p className="home-wifi-hint">손님 기기는 인터넷만 쓰고, 집 안 기기에는 닿지 않아요.</p>}
                {!w.guest && mains > 1 && w.band && bandHint[w.band] && <p className="home-wifi-hint">{bandHint[w.band]}</p>}
                <dl className="home-wifi-rows">
                  <WifiPasswordRow network={w} showLabel="비밀번호 보기" />
                </dl>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

/* ---------- 메시 공유기 ---------- */

interface Node {
  mac: string
  name: string
  online: boolean
}

function MeshSection() {
  const q = useRpc<MeshTopology>('easymesh/show/agent', undefined, { refetchInterval: 30_000, retry: false })

  const nodes = useMemo(() => {
    const out: Node[] = []
    const add = (a: MeshNode, fallback: string) => {
      const mac = a.mac?.toUpperCase()
      if (!mac || out.some((n) => n.mac === mac)) return
      out.push({ mac, name: a.nickname?.trim() || fallback, online: nodeOnline(a) })
    }
    for (const c of q.data?.controller ?? []) add(c, '메인 공유기')
    const agents = q.data?.agent ?? []
    agents.forEach((a, i) => add(a, `추가 공유기 ${i + 1}`))
    return out
  }, [q.data])

  if (q.isError || (q.data && nodes.length === 0)) return null
  const off = nodes.filter((n) => !n.online).length

  return (
    <section className="home-section">
      <h2 className="home-section-title">집 안의 공유기</h2>
      <p className="home-section-desc">
        여러 곳에 놓인 공유기가 서로 이어져 집 전체에 같은 와이파이를 만들어요(메시).
        {off > 0 && ' 꺼진 공유기가 있으면 전원 플러그가 꽂혀 있는지 확인해 주세요.'}
      </p>
      {!q.data ? (
        <div className="home-card">
          <Skeleton rows={3} />
        </div>
      ) : (
        <ul className="home-card home-nodes">
          {nodes.map((n) => (
            <li key={n.mac} className={`home-node ${n.online ? 'is-ok' : 'is-bad'}`}>
              <span className="home-node-mark" aria-hidden />
              <span className="home-node-name">{n.name}</span>
              <span className="home-node-state">{n.online ? '잘 연결됨' : '연결 끊김'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
