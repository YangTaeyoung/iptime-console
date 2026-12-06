import { lazy } from 'react'
import { makeTabbed } from './components/Tabbed'
import { PageHeader } from './components/patterns'
import { Term } from './components/Term'

const L = lazy

const wrap = (title: string, description: React.ReactNode) => (tabs: React.ReactNode) => (
  <PageHeader title={title} description={description} tabs={tabs} />
)

export const InternetPage = makeTabbed(
  [
    { id: 'wan', label: '연결', Component: L(() => import('./features/internet/Wan')) },
    { id: 'dns', label: 'DNS', Component: L(() => import('./features/internet/Dns')) },
  ],
  wrap('인터넷 연결', <>통신사 회선과 공유기가 어떻게 연결되어 있는지, 그리고 주소를 찾을 때 쓰는 <Term k="dns" />를 설정합니다.</>),
)

export const WirelessPage = makeTabbed(
  [
    { id: 'networks', label: '무선 네트워크', Component: L(() => import('./features/wireless/Wireless')) },
    { id: 'mac', label: 'MAC 필터', Component: L(() => import('./features/wireless/MacFilter')) },
    { id: 'wps', label: 'WPS', Component: L(() => import('./features/wireless/Wps')) },
    { id: 'bridge', label: '멀티 브리지', Component: L(() => import('./features/wireless/Bridge')) },
  ],
  wrap('무선 네트워크', '와이파이 이름·암호·채널과, 자주 쓰지 않는 무선 부가 기능을 한곳에서 다룹니다.'),
)

export const InboundPage = makeTabbed(
  [
    { id: 'forward', label: '포트포워드', Component: L(() => import('./features/routing/PortForward')) },
    { id: 'dmz', label: 'DMZ · Twin IP', Component: L(() => import('./features/routing/Dmz')) },
    { id: 'nat', label: 'NAT · UPnP', Component: L(() => import('./features/routing/Nat')) },
  ],
  wrap('외부 접속 열기', '인터넷에서 집 안 기기로 들어오는 연결을 어떻게 전달할지 정합니다.'),
)

export const LogsPage = makeTabbed(
  [
    { id: 'logs', label: '로그', Component: L(() => import('./features/status/Logs')) },
    { id: 'settings', label: '기록 · 알림 설정', Component: L(() => import('./features/system/Logging')) },
  ],
  wrap('시스템 로그', '공유기가 남긴 기록을 보고, 무엇을 기록하고 어디로 알릴지 정합니다.'),
)

export const AdminAccessPage = makeTabbed(
  [
    { id: 'account', label: '관리자 계정', Component: L(() => import('./features/system/Admin')) },
    { id: 'remote', label: '원격 관리', Component: L(() => import('./features/system/Remote')) },
    { id: 'limit', label: '접근 제한', Component: L(() => import('./features/security/Access')) },
  ],
  wrap('관리 접속', '누가, 어디에서 이 공유기 관리 화면에 들어올 수 있는지 정합니다.'),
)

export const SharingPage = makeTabbed(
  [
    { id: 'services', label: '공유 서비스', Component: L(() => import('./features/usb/Services')) },
    { id: 'users', label: '사용자 계정', Component: L(() => import('./features/usb/Users')) },
  ],
  wrap('파일 공유', 'USB 디스크를 네트워크 드라이브·FTP 로 열고, 들어올 사람의 계정을 관리합니다.'),
)

export const AdvancedPage = makeTabbed(
  [
    { id: 'time', label: '시간 · LED', Component: L(() => import('./features/system/TimeLed')) },
    { id: 'snmp', label: 'SNMP · TR-069', Component: L(() => import('./features/system/Snmp')) },
    { id: 'macvlan', label: '가상 MAC', Component: L(() => import('./features/routing/Macvlan')) },
  ],
  wrap('고급 설정', '대부분은 손댈 일이 없는 설정입니다.'),
)
