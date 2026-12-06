import { useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { Button, Dialog } from './ui'
import { Icon } from './icons'
import { toast } from './toast'
import './wifi-qr.css'

qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']

export interface WifiNetwork {
  ssid: string
  password?: string
  /** 공유기의 보안 방식 값(open_none, wpa2psk_aes …) */
  authenc: string
  hidden?: boolean
}

export function wifiQrType(authenc: string): 'WPA' | 'WEP' | 'nopass' {
  if (authenc === 'open_none' || authenc === 'owe_aes') return 'nopass'
  if (authenc.includes('wep')) return 'WEP'
  return 'WPA'
}

export function hasWifiPassword(n: WifiNetwork): boolean {
  return wifiQrType(n.authenc) !== 'nopass' && !!n.password
}

/** WIFI: 페이로드의 필드 값에서 \ ; , : " 앞에 역슬래시를 붙인다 */
export function escapeWifiField(v: string): string {
  return v.replace(/[\\;,:"]/g, (c) => `\\${c}`)
}

export function wifiPayload(n: WifiNetwork): string {
  const t = wifiQrType(n.authenc)
  const pass = t === 'nopass' ? '' : escapeWifiField(n.password ?? '')
  return `WIFI:T:${t};S:${escapeWifiField(n.ssid)};P:${pass};H:${n.hidden ? 'true' : 'false'};;`
}

const QUIET = 4

/** 와이파이 접속 QR. 흰 카드 위에 어두운 모듈을 SVG 경로 하나로 그린다. */
export function WifiQr({ network, size = 240, className = '' }: { network: WifiNetwork; size?: number; className?: string }) {
  const payload = wifiPayload(network)
  const { d, dim } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(payload, 'Byte')
    qr.make()
    const n = qr.getModuleCount()
    let path = ''
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) path += `M${c + QUIET} ${r + QUIET}h1v1h-1z`
      }
    }
    return { d: path, dim: n + QUIET * 2 }
  }, [payload])

  return (
    <span className={`wifi-qr ${className}`} style={{ ['--qr-size' as string]: `${size}px` }}>
      <svg viewBox={`0 0 ${dim} ${dim}`} shapeRendering="crispEdges" role="img" aria-label={`와이파이 “${network.ssid}” 접속 QR 코드`}>
        <path d={d} />
      </svg>
    </span>
  )
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast('비밀번호를 복사했어요.')
  } catch {
    toast('복사하지 못했어요. 비밀번호 보기를 눌러 직접 적어 주세요.', 'bad')
  }
}

/** 비밀번호 한 줄: 처음엔 가려 두고, 보기·복사 버튼을 붙인다 */
export function WifiPasswordRow({
  network,
  showLabel = '보기',
  copy = true,
}: {
  network: WifiNetwork
  showLabel?: string
  copy?: boolean
}) {
  const [shown, setShown] = useState(false)
  if (!hasWifiPassword(network)) {
    return (
      <div className="wifi-share-row">
        <dt>비밀번호</dt>
        <dd>없음 (누구나 연결)</dd>
      </div>
    )
  }
  const password = network.password ?? ''
  return (
    <div className="wifi-share-row">
      <dt>비밀번호</dt>
      <dd>
        <span className={`wifi-secret ${shown ? '' : 'is-masked'}`}>{shown ? password : '••••••••'}</span>
      </dd>
      <Button size="s" tone="ghost" onClick={() => setShown((v) => !v)} aria-pressed={shown}>
        <Icon name={shown ? 'eye-off' : 'eye'} />
        {shown ? '숨기기' : showLabel}
      </Button>
      {copy && (
        <Button size="s" tone="ghost" onClick={() => copyText(password)} aria-label="비밀번호 복사">
          <Icon name="copy" />
          복사
        </Button>
      )}
    </div>
  )
}

export function WifiShareDialog({ open, onClose, network }: { open: boolean; onClose: () => void; network: WifiNetwork | null }) {
  return (
    <Dialog
      open={open && !!network}
      onClose={onClose}
      title="와이파이 QR로 공유"
      actions={
        <Button tone="primary" onClick={onClose}>
          닫기
        </Button>
      }
    >
      {network && open && (
        <div className="wifi-share">
          <WifiQr network={network} size={280} />
          <p className="wifi-share-hint">휴대폰 카메라로 비추면 바로 연결돼요</p>
          <dl className="wifi-share-rows">
            <div className="wifi-share-row">
              <dt>와이파이</dt>
              <dd>{network.ssid}</dd>
            </div>
            <WifiPasswordRow network={network} />
          </dl>
        </div>
      )}
    </Dialog>
  )
}

/** “QR로 공유” 버튼과 공유 대화상자 */
export function WifiShareButton({ network, label = 'QR로 공유' }: { network: WifiNetwork; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="s" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <WifiShareDialog open={open} onClose={() => setOpen(false)} network={network} />
    </>
  )
}
