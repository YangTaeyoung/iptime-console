import type { LucideIcon } from 'lucide-react'
import wireguard from '../assets/services/wireguard.svg'
import wireguardColor from '../assets/services/wireguard-color.svg'
import openvpn from '../assets/services/openvpn.svg'
import dlna from '../assets/services/dlna.svg'
import transmission from '../assets/services/transmission.svg'
import samba from '../assets/services/samba.svg'
import cups from '../assets/services/cups.svg'
import mcp from '../assets/services/mcp.svg'

const brands = { wireguard, openvpn, dlna, transmission, samba, cups, mcp }
/** 고유 색이 없는 로고: 언제나 글자색으로 칠한다 */
/** 원래 색으로 그릴 때 쓰는 별도 파일 */
const colorSrc: Partial<Record<BrandName, string>> = { wireguard: wireguardColor }
const inkOnly = new Set<string>(['mcp'])
/** 타일 모양 로고: 실루엣으로 바꾸면 네모가 되므로 언제나 원래 색으로 그린다 */
const colorOnly = new Set<string>(['cups'])
export type BrandName = keyof typeof brands

export interface BrandIcon {
  brand: BrandName
}
export type IconSpec = LucideIcon | BrandIcon

export const brand = (name: BrandName): BrandIcon => ({ brand: name })

export const brandSrc = (name: BrandName) => brands[name]

/**
 * 메뉴 아이콘. 서비스 로고는 mono 이면 현재 글자색으로 칠한 실루엣(mask),
 * 아니면 원래 색 그대로 그린다.
 */
export function NavIcon({ icon, size = 18, mono = false, className }: { icon: IconSpec; size?: number; mono?: boolean; className?: string }) {
  if ('brand' in icon) {
    const src = brands[icon.brand]
    if ((mono && !colorOnly.has(icon.brand)) || inkOnly.has(icon.brand))
      return (
        <span
          aria-hidden
          className={`nav-icon brand-mask ${className ?? ''}`}
          style={{ width: size, height: size, maskImage: `url("${src}")`, WebkitMaskImage: `url("${src}")` }}
        />
      )
    return <img aria-hidden alt="" src={colorSrc[icon.brand] ?? src} width={size} height={size} className={`nav-icon brand-img ${className ?? ''}`} />
  }
  const I = icon
  return <I aria-hidden size={size} strokeWidth={1.75} className={`nav-icon ${className ?? ''}`} />
}
