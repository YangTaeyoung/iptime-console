export interface ProductInfo {
  name: string
  id: string
  mac: string
  version: string
  wan_mac: string
  mesh_support?: string
}

export interface SystemInfo {
  version: string
  uptime: number
  remote_port: number
  connected_period: number
  wan_link: string | null
  dhcpd: { enable: boolean; startip: string; endip: string }
  easymesh?: { role: string; info: { band: string; enable: boolean; ssid: string }[] }
}

export interface InterfaceInfo {
  type: string
  ifname: string
  link: boolean
  status: string
  protocol_status: string
  mac: string
  ip: string
  mask: string
  gateway: string
  mtu: number
  connected_period: number
}

export interface PortStat {
  type: 'wan' | 'lan'
  port: number
  rx: { packet: number; byte: number; error?: number; drop?: number; crc?: number }
  tx: { packet: number; byte: number }
}

export interface PortLinkStatus {
  type: 'wan' | 'lan'
  port: number
  link: string | null
}

export interface StationWireless {
  bss: string
  duration: number
  rssi: number
  normal_power: number
  down_speed: number
  up_speed: number
  down_bytes: number
  up_bytes: number
}

export interface StationWired {
  port: string
  link: number
  down_bytes: number
  up_bytes: number
}

export interface Station {
  mac: string
  info: {
    ip: string
    type: string
    name: string
    product_id: string
    product_name: string
    ptype: string
    icon: string
  }
  connection: {
    type: 'wireless' | 'wired'
    upstream_mac: string
    wireless?: StationWireless
    wired?: StationWired
  }
}

export interface EasyMeshInfo {
  active: boolean
  role: string
  info: { band: string; count: number }[]
}

export interface MeshAgent {
  mac: string
  nickname?: string
  product_name?: string
  product_id?: string
  [k: string]: unknown
}

export interface SyslogEntry {
  id: number
  level: number
  timestamp: string
  message: string
}

export interface DhcpLease {
  mac: string
  ip: string
  remaining: number
  desc: string
}
