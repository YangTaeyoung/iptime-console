export interface MeshNode {
  mac: string
  nickname?: string
  product_name?: string
  connection?: string
  link?: number
  near_agent_rssi?: string
  upstream_mac?: string
  status?: string
  'apcp-status'?: string
}

export interface MeshTopology {
  controller?: MeshNode[]
  agent?: MeshNode[]
}

const OFFLINE = /^(0|false|no|off|down|missing|not_connected|disconnected|offline|fail|error)$/i

export function nodeOnline(a: MeshNode): boolean {
  if (a['apcp-status'] && a['apcp-status'].toUpperCase() !== 'OK') return false
  return !OFFLINE.test(String(a.status ?? '').replace(/[- ]/g, '_')) && !OFFLINE.test(String(a.connection ?? '').replace(/[- ]/g, '_'))
}
