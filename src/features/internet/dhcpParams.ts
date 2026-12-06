export interface DhcpConfig {
  ntag: string
  enable: boolean
  min_ip: string
  max_ip: string
  mask: string
  gateway: string
  dns: string[]
  leasetime: number
  dns_suffix: string
  manual_range: boolean
  manual_mask: boolean
  manual_gateway: boolean
  manual_dns: boolean
  check_arp?: boolean
}

/** dhcpd/config/set params. 수동 지정한 항목(또는 all=true 일 때 범위·마스크·게이트웨이 전부)만 값을 싣는다. */
export function dhcpSetParams(d: DhcpConfig, all = false): Record<string, unknown> {
  if (!d.enable) return { ntag: d.ntag || 'lan', enable: false }
  const p: Record<string, unknown> = { ntag: d.ntag || 'lan', enable: true }
  if (d.manual_range || d.manual_mask || d.manual_gateway || all) {
    p.min_ip = d.min_ip
    p.max_ip = d.max_ip
  }
  if (d.manual_mask || all) p.mask = d.mask
  if (d.manual_gateway || all) p.gateway = d.gateway
  if (d.manual_dns) p.dns = [d.dns[0] ?? '', d.dns[1] ?? '']
  p.manual_range = d.manual_range
  p.manual_mask = d.manual_mask
  p.manual_gateway = d.manual_gateway
  p.manual_dns = d.manual_dns
  p.leasetime = d.leasetime
  p.dns_suffix = d.dns_suffix
  return p
}
