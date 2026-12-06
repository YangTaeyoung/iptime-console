import { useMemo } from 'react'
import { useRpc } from '../../api/hooks'
import type { DhcpLease, ProductInfo, Station } from '../../api/types'

interface MeshNode {
  mac: string
  nickname?: string
  product_name?: string
}

interface MeshTopology {
  controller?: MeshNode[]
  agent?: MeshNode[]
}

export interface NodeInfo {
  mac: string
  name: string
  controller: boolean
}

export function macKey(mac: string | undefined | null): string {
  return (mac ?? '').replace(/-/g, ':').toUpperCase()
}

/** 메시 컨트롤러·에이전트의 MAC → 별명 목록 */
export function useMeshNodes() {
  const mesh = useRpc<MeshTopology>('easymesh/show/agent', undefined, { refetchInterval: 60_000, retry: false })
  const product = useRpc<ProductInfo>('product/info', undefined, { staleTime: Infinity })
  const nodes = useMemo(() => {
    const list: NodeInfo[] = []
    const add = (n: MeshNode, controller: boolean) => {
      const mac = macKey(n.mac)
      if (!mac || list.some((x) => x.mac === mac)) return
      list.push({ mac, name: n.nickname || n.product_name || (controller ? '메인 공유기' : '메시 노드'), controller })
    }
    for (const c of mesh.data?.controller ?? []) add(c, true)
    if (!list.length && product.data?.mac) add({ mac: product.data.mac, product_name: product.data.name }, true)
    for (const a of mesh.data?.agent ?? []) add(a, false)
    return list
  }, [mesh.data, product.data])
  const nameOf = (mac: string) => nodes.find((n) => n.mac === macKey(mac))?.name ?? mac
  return { nodes, nameOf }
}

export function useStationList(refetchInterval: number | false = 15_000) {
  return useRpc<Station[]>('network/interface/lan/stations', undefined, { refetchInterval })
}

export function useLeases() {
  return useRpc<DhcpLease[]>('dhcpd/lease/show', undefined, { refetchInterval: 60_000, retry: false })
}

/** 기기 이름: 공유기에 붙인 이름 → 제품명 → DHCP 호스트 이름 → MAC */
export function displayName(s: Station, leaseDesc?: string): string {
  return s.info.name?.trim() || s.info.product_name?.trim() || leaseDesc?.trim() || s.mac
}
