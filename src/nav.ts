import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import {
  Activity, ArrowRightLeft, Ban, Blocks, BrickWall, CalendarClock, ChartColumn, CircuitBoard, DatabaseBackup, Earth, EthernetPort, Gauge, Globe, HardDrive, Hash, History, KeyRound, Lock, Map, MonitorSmartphone, Network, PlugZap, Power, Radar, Route, ScrollText, Settings, Shield, ShieldAlert, Signal, Signpost, SlidersHorizontal, SlidersVertical, Split, Tv, Usb, UserCog, Waypoints, Wifi,
  type LucideIcon,
} from 'lucide-react'
import { brand, type IconSpec } from './components/NavIcon'
import { AdminAccessPage, AdvancedPage, InboundPage, InternetPage, LogsPage, SharingPage, WirelessPage } from './merged'

export interface PageDef {
  path: string
  label: string
  icon: IconSpec
  /** 메뉴에 노출하지 않는 하위 경로 */
  hidden?: boolean
  Component: LazyExoticComponent<ComponentType> | ComponentType
}

export interface NavGroup {
  id: string
  label: string
  icon: LucideIcon
  color: string
  pages: PageDef[]
}

const L = (f: () => Promise<{ default: ComponentType }>) => lazy(f)

export const groups: NavGroup[] = [
  {
    id: 'status',
    label: '현황',
    icon: Activity,
    color: 'var(--series-lan)',
    pages: [
      { path: '/', icon: Gauge, label: '모니터링', Component: L(() => import('./features/dashboard/Dashboard')) },
      { path: '/devices', icon: MonitorSmartphone, label: '접속 기기', Component: L(() => import('./features/status/Devices')) },
      { path: '/devices/:mac', icon: MonitorSmartphone, label: '기기 상세', hidden: true, Component: L(() => import('./features/devices/DeviceDetail')) },
      { path: '/usage', icon: ChartColumn, label: '사용량 통계', Component: L(() => import('./features/usage/Usage')) },
      { path: '/quality', icon: Signal, label: '인터넷 품질', Component: L(() => import('./features/status/Quality')) },
      { path: '/history', icon: History, label: '연결 이력', Component: L(() => import('./features/status/History')) },
      { path: '/logs', icon: ScrollText, label: '시스템 로그', Component: LogsPage },
    ],
  },
  {
    id: 'internet',
    label: '인터넷 · 내부망',
    icon: Globe,
    color: 'var(--series-wan)',
    pages: [
      { path: '/internet/wan', icon: Earth, label: '인터넷 연결', Component: InternetPage },
      { path: '/internet/lan', icon: Network, label: '내부 네트워크', Component: L(() => import('./features/internet/Lan')) },
      { path: '/internet/dhcp', icon: Hash, label: 'DHCP 서버', Component: L(() => import('./features/internet/Dhcp')) },
      { path: '/internet/iptv', icon: Tv, label: 'IPTV', Component: L(() => import('./features/internet/Iptv')) },
    ],
  },
  {
    id: 'wireless',
    label: '무선 · 메시',
    icon: Wifi,
    color: 'var(--series-5g)',
    pages: [
      { path: '/wireless', icon: Wifi, label: '무선 네트워크', Component: WirelessPage },
      { path: '/wireless/mesh', icon: Waypoints, label: 'EasyMesh', Component: L(() => import('./features/wireless/Mesh')) },
    ],
  },
  {
    id: 'routing',
    label: '포트 · 경로',
    icon: Split,
    color: 'var(--series-2g)',
    pages: [
      { path: '/routing/portforward', icon: ArrowRightLeft, label: '외부 접속 열기', Component: InboundPage },
      { path: '/routing/routes', icon: Route, label: '정적 경로', Component: L(() => import('./features/routing/Routes')) },
      { path: '/routing/ports', icon: EthernetPort, label: '포트 설정', Component: L(() => import('./features/routing/Ports')) },
    ],
  },
  {
    id: 'security',
    label: '보안',
    icon: Shield,
    color: 'var(--red)',
    pages: [
      { path: '/security/firewall', icon: BrickWall, label: '방화벽', Component: L(() => import('./features/security/Firewall')) },
      { path: '/security/geoip', icon: Map, label: '국가별 차단', Component: L(() => import('./features/security/GeoIp')) },
      { path: '/security/dos', icon: ShieldAlert, label: '공격 방어', Component: L(() => import('./features/security/Dos')) },
      { path: '/security/url', icon: Ban, label: '사이트 차단', Component: L(() => import('./features/security/Url')) },
    ],
  },
  {
    id: 'vpn',
    label: 'VPN',
    icon: Lock,
    color: 'var(--green)',
    pages: [
      { path: '/vpn/wireguard', icon: brand('wireguard'), label: 'WireGuard', Component: L(() => import('./features/vpn/WireGuard')) },
      { path: '/vpn/pptp', icon: KeyRound, label: 'PPTP · L2TP', Component: L(() => import('./features/vpn/PptpL2tp')) },
      { path: '/vpn/client', icon: PlugZap, label: 'VPN 클라이언트', Component: L(() => import('./features/vpn/Client')) },
    ],
  },
  {
    id: 'usb',
    label: 'USB · 공유',
    icon: Usb,
    color: 'var(--series-6g)',
    pages: [
      { path: '/usb', icon: HardDrive, label: 'USB 장치', Component: L(() => import('./features/usb/Devices')) },
      { path: '/usb/services', icon: brand('samba'), label: '파일 공유', Component: SharingPage },
      { path: '/usb/media', icon: brand('dlna'), label: '미디어 · 토렌트', Component: L(() => import('./features/usb/Media')) },
      { path: '/usb/printer', icon: brand('cups'), label: '프린터', Component: L(() => import('./features/usb/Printer')) },
    ],
  },
  {
    id: 'services',
    label: '부가 기능',
    icon: Blocks,
    color: 'var(--series-wan-up)',
    pages: [
      { path: '/services/ddns', icon: Signpost, label: 'DDNS', Component: L(() => import('./features/services/Ddns')) },
      { path: '/services/wol', icon: Power, label: '원격 켜기 (WOL)', Component: L(() => import('./features/services/Wol')) },
      { path: '/services/qos', icon: SlidersHorizontal, label: '속도 제한 (QoS)', Component: L(() => import('./features/services/Qos')) },
      { path: '/services/routine', icon: CalendarClock, label: '예약 작업', Component: L(() => import('./features/services/Routine')) },
      { path: '/services/hostscan', icon: Radar, label: '네트워크 스캔', Component: L(() => import('./features/services/HostScan')) },
      { path: '/services/mcp', icon: brand('mcp'), label: 'AI 에이전트 연결', Component: L(() => import('./features/mcp/Connect')) },
    ],
  },
  {
    id: 'system',
    label: '시스템',
    icon: Settings,
    color: 'var(--ink-2)',
    pages: [
      { path: '/system/admin', icon: UserCog, label: '관리 접속', Component: AdminAccessPage },
      { path: '/system/firmware', icon: CircuitBoard, label: '펌웨어', Component: L(() => import('./features/system/Firmware')) },
      { path: '/system/maintenance', icon: DatabaseBackup, label: '백업 · 재시작', Component: L(() => import('./features/system/Maintenance')) },
      { path: '/system/advanced', icon: SlidersVertical, label: '고급 설정', Component: AdvancedPage },
    ],
  },
]

/** 합쳐진 옛 경로 → 새 경로 */
export const redirects: [string, string][] = [
  ['/internet/dns', '/internet/wan?tab=dns'],
  ['/wireless/mac', '/wireless?tab=mac'],
  ['/wireless/wps', '/wireless?tab=wps'],
  ['/wireless/bridge', '/wireless?tab=bridge'],
  ['/routing/dmz', '/routing/portforward?tab=dmz'],
  ['/routing/nat', '/routing/portforward?tab=nat'],
  ['/routing/macvlan', '/system/advanced?tab=macvlan'],
  ['/security/access', '/system/admin?tab=limit'],
  ['/usb/users', '/usb/services?tab=users'],
  ['/system/remote', '/system/admin?tab=remote'],
  ['/system/time', '/system/advanced'],
  ['/system/snmp', '/system/advanced?tab=snmp'],
  ['/system/logging', '/logs?tab=settings'],
]

export const allPages = groups.flatMap((g) => g.pages.map((p) => ({ ...p, group: g })))

/** 경로에 해당하는 페이지 정의. 숨은 하위 경로(:param)도 찾는다. */
export function pageAt(pathname: string) {
  return (
    allPages.find((p) => p.path === pathname) ??
    allPages.find((p) => p.path.includes(':') && new RegExp(`^${p.path.replace(/:[^/]+/g, '[^/]+')}$`).test(pathname))
  )
}

export function groupOf(pathname: string): NavGroup | undefined {
  let best: { g: NavGroup; len: number } | undefined
  for (const g of groups)
    for (const p of g.pages) {
      const match = p.path === '/' ? pathname === '/' : pathname === p.path || pathname.startsWith(p.path + '/')
      if (match && (!best || p.path.length > best.len)) best = { g, len: p.path.length }
    }
  return best?.g
}
