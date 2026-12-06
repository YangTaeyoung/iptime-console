import { useCallback } from 'react'
import { useDeviceBook, type BookDevice } from '../api/admin'

export interface DeviceLabel {
  /** 화면에 보일 이름 */
  name: string
  /** 사용자가 붙인 별명 */
  alias: string | null
  /** 공유기가 아는 이름 */
  routerName: string | null
  vendor: string | null
  random: boolean
  firstSeen: string | null
  /** 이름이 MAC 이나 추정뿐이라 별명을 붙이면 좋은 기기 */
  unnamed: boolean
}

const isRandom = (mac: string) => /^.[26AE]/i.test(mac)

export function labelOf(mac: string, routerName: string | null | undefined, alias?: string | null, book?: BookDevice): DeviceLabel {
  const rn = routerName?.trim() || null
  const vendor = book?.vendor ?? null
  const random = book?.random ?? isRandom(mac.replace(/[^0-9a-f]/gi, ''))
  const name = alias || rn || (vendor ? `${vendor} 기기` : random ? '이름 없는 기기' : mac)
  return { name, alias: alias ?? null, routerName: rn, vendor, random, firstSeen: book?.firstSeen ?? null, unnamed: !alias && !rn }
}

/** 별명 → 공유기 이름 → 제조사 추정 → MAC 순으로 이름을 정한다. */
export function useDeviceLabels() {
  const book = useDeviceBook()
  const data = book.data
  const label = useCallback(
    (mac: string, routerName?: string | null) => {
      const key = mac.toUpperCase()
      return labelOf(key, routerName, data?.aliases[key], data?.devices[key])
    },
    [data],
  )
  return { label, ready: !!data, available: !book.isError }
}

/** firstSeen 이 within 밀리초 안이면 새 기기 */
export const isNew = (firstSeen: string | null, within = 86_400_000) => !!firstSeen && Date.now() - Date.parse(firstSeen) < within
