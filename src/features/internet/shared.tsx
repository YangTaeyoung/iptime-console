import { useState, type InputHTMLAttributes } from 'react'
import { Icon } from '../../components/icons'
import { isValidIPv4 } from '../../lib/format'

/** 기본으로 가려 두고 눈 버튼으로 보이게 하는 비밀번호 입력 */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false)
  return (
    <span className="input-wrap">
      <input {...props} className="input" type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="input-suffix-btn"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
      >
        <Icon name={show ? 'eye-off' : 'eye'} />
      </button>
    </span>
  )
}

export function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, p) => ((acc << 8) | (Number(p) & 255)) >>> 0, 0)
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.')
}

export function isValidMask(mask: string): boolean {
  if (!isValidIPv4(mask)) return false
  const n = ipToInt(mask)
  if (n === 0) return false
  const inv = ~n >>> 0
  return (inv & (inv + 1)) === 0
}

export function maskBits(mask: string): number {
  let n = ipToInt(mask)
  let c = 0
  while (n & 0x80000000) {
    c++
    n = (n << 1) >>> 0
  }
  return c
}

export function sameSubnet(a: string, b: string, mask: string): boolean {
  if (!isValidIPv4(a) || !isValidIPv4(b) || !isValidIPv4(mask)) return false
  const m = ipToInt(mask)
  return ((ipToInt(a) & m) >>> 0) === ((ipToInt(b) & m) >>> 0)
}

/** 내부 IP·마스크로 기본 대여 범위(네트워크+1 ~ 브로드캐스트-1, 공유기 주소 제외)를 만든다 */
export function defaultDhcpRange(ip: string, mask: string): { min: string; max: string } {
  const m = ipToInt(mask)
  const net = (ipToInt(ip) & m) >>> 0
  const bc = (net | (~m >>> 0)) >>> 0
  const own = ipToInt(ip)
  let min = net + 1
  let max = bc - 1
  if (own === min) min = own + 1
  else if (own === max) max = max - 1
  return { min: intToIp(min), max: intToIp(max) }
}

export const subnetOptions = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30].map((bits) => {
  const n = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  const mask = intToIp(n)
  return { value: mask, label: `${mask} (/${bits}, 기기 ${(2 ** (32 - bits) - 2).toLocaleString('ko-KR')}대)` }
})

export function ipError(v: string | undefined, label: string, required = true): string | null {
  const s = (v ?? '').trim()
  if (!s) return required ? `${label}를 입력하세요.` : null
  return isValidIPv4(s) ? null : `${label} 형식이 잘못되었습니다. 예: 192.168.0.10`
}

export function toInt(v: string): number {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}
