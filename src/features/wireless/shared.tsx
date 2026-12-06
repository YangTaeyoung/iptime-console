import { useCallback, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { describeError, rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { useConfig, type ConfigHandle } from '../../components/patterns'
import { Icon } from '../../components/icons'
import { Notice, Tag } from '../../components/ui'
import { toast } from '../../components/toast'

/* ---------- 응답 모양 ---------- */

export type Band = '2g' | '5g' | '6g' | '5g2' | '6g2'

export interface BandInfo {
  band: Band
  activated: boolean
  configured: boolean
  suspended: boolean
  suspended_reason: string
  channel: string
  bandwidth: number
  dfs_status: 'normal' | 'silence' | 'switching' | string
  dfs_wait: number
  scanning: boolean
}

export interface BandShow {
  band: Band
  channel: string
  mode: string
  width: number
  country: string
  beacon_interval: number
  power: number
  wps: boolean
  wmm: boolean
  num_of_stream?: number
  num_of_streams?: number
  distance: number
  mu_mimo_mode: boolean
  stbc: boolean
  ldpc: boolean
  vht_for_2g?: boolean
}

export interface RadiusConf {
  server: string
  port: number
  enable_port: boolean
  secret: string
}

export interface BssShow {
  bss: string
  enable: boolean
  ssid: string
  hide: boolean
  authenc: string
  password?: string
  access: 'all' | 'internet'
  maxsta: number
  band?: string[]
  radius?: RadiusConf | null
}

export interface WirelessInfo {
  band: Band
  authenc_personal: string[]
  authenc_enterprise: string[]
  recommend_authenc: string
  mode: string[]
  width: number[]
  dfs: boolean
  zerodfs: boolean
  maxmac: number
  country: string[]
}

export interface MeshWifi {
  type: 'main' | 'guest'
  enable: boolean
  hide: boolean
  access: 'all' | 'internet'
  ssid: string
  password: string
  authenc: string
}

export interface MeshWifiBand {
  band: Band
  enable: boolean
  separated: boolean
  bss: MeshWifi[]
}

export interface MeshAutoReboot {
  enable: boolean
  hour: number
  min: number
  seq_reboot: boolean
  controller_reboot: boolean
  day: string[]
}

export interface MeshGlobal {
  enable: boolean
  role: 'controller' | 'agent'
  syncauth: boolean
  bh_wired_lock: boolean
  bh_noreboot?: boolean
  bh_sae: boolean
  steering_level?: number
  density_control?: { enable: boolean; rssi: number }
  auto_reboot?: MeshAutoReboot
  ft_band?: string[]
}

export interface MeshConfig {
  global: MeshGlobal
  wifi_all: MeshWifi[]
  wifi_band: MeshWifiBand[]
}

/* ---------- 문구 ---------- */

export const bandName: Record<string, string> = {
  '2g': '2.4 GHz',
  '5g': '5 GHz',
  '5g2': '5 GHz-2',
  '6g': '6 GHz',
  '6g2': '6 GHz-2',
}

export const bandSeries: Record<string, string> = {
  '2g': 'var(--series-2g)',
  '5g': 'var(--series-5g)',
  '5g2': 'var(--series-5g)',
  '6g': 'var(--series-6g)',
  '6g2': 'var(--series-6g)',
}

export function bandOrder(b: string): number {
  return ['2g', '5g', '5g2', '6g', '6g2'].indexOf(b)
}

export const authencLabel: Record<string, string> = {
  open_none: '암호 없음 (누구나 접속)',
  owe_aes: 'Enhanced Open (OWE, 암호 없음)',
  wpa2psk_aes: 'WPA2-PSK + AES',
  wpa2psk_aes_ex: 'WPA2-PSK (2.4/5 GHz) · WPA3-SAE (6 GHz)',
  wpa3saewpa2psk_aes: 'WPA3-SAE / WPA2-PSK + AES',
  wpa3sae_aes: 'WPA3-SAE + AES',
  wpapskwpa2psk_aes: 'WPA-PSK / WPA2-PSK + AES',
  wpapsk_aes: 'WPA-PSK + AES',
  wpa2psk_aestkip: 'WPA2-PSK + TKIP/AES',
  wpapskwpa2psk_aestkip: 'WPA-PSK / WPA2-PSK + TKIP/AES',
  wpapsk_aestkip: 'WPA-PSK + TKIP/AES',
  wpapsk_tkip: 'WPA-PSK + TKIP',
  auto_wep: '자동 + WEP',
  open_wep: '개방 + WEP',
  shared_wep: '공유 + WEP',
  wpa2_aes: 'WPA2 기업용 + AES',
  wpawpa2_aestkip: 'WPA/WPA2 기업용 + TKIP/AES',
  wpa_aes: 'WPA 기업용 + AES',
  wpa3_aes: 'WPA3 기업용 + AES',
}

export function authLabel(a: string): string {
  return authencLabel[a] ?? a
}

export function isOpenAuth(a: string): boolean {
  return a === 'open_none' || a === 'owe_aes'
}

/* ---------- 채널 ---------- */

/** "52.50" → 주 채널 52 */
export function primaryChannel(ch: string | undefined): number | null {
  if (!ch) return null
  const n = Number(ch.split('.')[0])
  return Number.isFinite(n) ? n : null
}

export function channelFreq(band: string, ch: number): string {
  if (band.startsWith('6g')) return `${((5950 + 5 * ch) / 1000).toFixed(3)} GHz`
  if (band.startsWith('5g')) return `${((5000 + 5 * ch) / 1000).toFixed(3)} GHz`
  return `${((2407 + 5 * ch) / 1000).toFixed(3)} GHz`
}

export function channelLabel(band: string, ch: string | undefined): string {
  if (!ch || ch === '0.0' || ch === '0') return '자동'
  const p = primaryChannel(ch)
  if (p == null) return ch
  return `${p} (${channelFreq(band, p)})`
}

export const dfsLabel: Record<string, string> = {
  normal: '정상',
  silence: '레이더 확인 중',
  switching: 'DFS 채널 이동 중',
}

/* ---------- 입력 검사 ---------- */

const enc = new TextEncoder()

export function byteLength(s: string): number {
  return enc.encode(s).length
}

export function ssidError(v: string): string | null {
  const n = byteLength(v)
  if (n === 0) return '무선 이름을 입력하세요.'
  if (n > 32) return `무선 이름은 32바이트까지입니다(지금 ${n}바이트). 한글은 한 글자에 3바이트입니다.`
  return null
}

export function passwordError(v: string, authenc: string): string | null {
  if (isOpenAuth(authenc)) return null
  if (authenc.includes('wep')) {
    const ok = [5, 13].includes(v.length) || ([10, 26].includes(v.length) && /^[0-9a-f]+$/i.test(v))
    return ok ? null : 'WEP 키는 5·13자 또는 16진수 10·26자입니다.'
  }
  const n = byteLength(v)
  if (n === 0) return '암호를 입력하세요.'
  if (n === 64) return /^[0-9a-f]+$/i.test(v) ? null : '64자 암호는 16진수(0-9, a-f)만 쓸 수 있습니다.'
  if (n < 8 || n > 63) return '암호는 8~63자입니다.'
  return null
}

/* ---------- 공통 부품 ---------- */

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false)
  return (
    <span className="input-wrap">
      <input {...props} className="input" type={show ? 'text' : 'password'} autoComplete="new-password" />
      <button
        type="button"
        className="input-suffix-btn"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? '암호 숨기기' : '암호 보기'}
      >
        <Icon name={show ? 'eye-off' : 'eye'} />
      </button>
    </span>
  )
}

export function BandMark({ band }: { band: string }) {
  return <span className="wl-band-mark" style={{ background: bandSeries[band] ?? 'var(--ink-3)' }} aria-hidden />
}

export function BandTitle({ band, extra }: { band: string; extra?: ReactNode }) {
  return (
    <span className="wl-band-title">
      <BandMark band={band} />
      {bandName[band] ?? band}
      {extra}
    </span>
  )
}

export function useMeshConfig() {
  return useRpc<MeshConfig>('easymesh/config', undefined, { staleTime: 15_000 })
}

/** EasyMesh 컨트롤러로 켜져 있으면 true, 확인 전이면 undefined */
export function useMeshActive(): { active: boolean | undefined; role: string | undefined; loading: boolean; error: unknown } {
  const q = useMeshConfig()
  return {
    active: q.data ? !!q.data.global?.enable : q.isError ? false : undefined,
    role: q.data?.global?.role,
    loading: q.isLoading,
    error: q.error,
  }
}

export function MeshLockNotice({ what }: { what: string }) {
  return (
    <Notice tone="info" title={`EasyMesh 를 쓰는 동안에는 ${what}을(를) 바꿀 수 없습니다.`}>
      <p>
        메시가 켜져 있으면 무선 설정은 메시 전체(이 공유기와 에이전트)에 함께 적용되므로, 공유기도 이 화면의 설정을 막아 둡니다.
        무선 이름과 암호는 <Link to="/wireless">무선 네트워크</Link>에서, 메시 동작은 <Link to="/wireless/mesh">EasyMesh</Link>에서 바꿉니다.
      </p>
    </Notice>
  )
}

export function RecommendTag() {
  return <Tag tone="green">권장</Tag>
}

/* ---------- 여러 호출로 저장하는 설정 ---------- */

export interface RpcCall {
  method: string
  params?: unknown
}

/** useConfig 와 같은 편집 흐름에서, 저장만 여러 RPC 호출로 나눠 보낸다 */
export function useCallsConfig<T>(
  method: string,
  opts: {
    readParams?: unknown
    toCalls: (draft: T, original: T) => RpcCall[]
    validate?: (draft: T) => string | null
    invalidate?: string[]
    successMessage?: string
  },
): ConfigHandle<T> {
  const base = useConfig<T>(method, { readParams: opts.readParams })
  const qc = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)
  const { draft, original } = base
  const { toCalls, validate, invalidate, successMessage } = opts

  const save = useCallback(async () => {
    if (draft === undefined || original === undefined) return
    const invalid = validate?.(draft)
    if (invalid) {
      setSaveError(new Error(invalid))
      toast(invalid, 'bad')
      return
    }
    const calls = toCalls(draft, original)
    if (!calls.length) return
    setSaving(true)
    setSaveError(null)
    try {
      for (const c of calls) await rpc(c.method, c.params)
      toast(successMessage ?? '저장했습니다.')
    } catch (e) {
      setSaveError(e)
      toast(describeError(e), 'bad')
    } finally {
      await qc.invalidateQueries({ queryKey: ['rpc', method] })
      for (const m of invalidate ?? []) qc.invalidateQueries({ queryKey: ['rpc', m] })
      setSaving(false)
    }
  }, [draft, original, toCalls, validate, invalidate, successMessage, qc, method])

  return { ...base, save, saving, saveError }
}

/** 확인 대화상자에 넣는 문단 목록 */
export function ConfirmLines({ lines }: { lines: ReactNode[] }) {
  return (
    <div className="wl-confirm">
      {lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  )
}
