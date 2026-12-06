import { Link } from 'react-router-dom'
import type { Station } from '../../api/types'
import { Drawer, KeyValue, Status, Tag } from '../../components/ui'
import { Pictogram, guessKind, kindLabel } from '../../components/Pictogram'
import { bandLabel, bandOf, formatBytes, formatDuration, rssiLabel, rssiTone } from '../../lib/format'

export function stationName(s: Station): string {
  return s.info.name?.trim() || s.info.product_name?.trim() || s.mac
}

export function DeviceDrawer({
  station,
  nodeName,
  onClose,
}: {
  station: Station | null
  nodeName: (mac: string) => string
  onClose: () => void
}) {
  const s = station
  const w = s?.connection.wireless
  const wd = s?.connection.wired
  const kind = s ? guessKind(s.info.name, s.info.product_name) : 'unknown'
  return (
    <Drawer open={!!s} onClose={onClose} title={s ? stationName(s) : ''}>
      {s && (
        <div className="device-detail">
          <div className="device-detail-head">
            <span className="device-detail-picto">
              <Pictogram kind={kind} size={44} />
            </span>
            <div>
              <p className="device-detail-kind">{kindLabel[kind]}</p>
              <p className="device-detail-ip num">{s.info.ip || 'IP 없음'}</p>
            </div>
          </div>
          {w && (
            <div className="device-signal">
              <div>
                <p className="device-signal-label">신호</p>
                <p className="device-signal-value num">
                  {w.rssi}
                  <span>dBm</span>
                </p>
                <Status tone={rssiTone(w.rssi)}>{rssiLabel(w.rssi)}</Status>
              </div>
              <div>
                <p className="device-signal-label">링크 속도 ↓ / ↑</p>
                <p className="device-signal-value num">
                  {w.down_speed}
                  <span>/ {w.up_speed} Mbps</span>
                </p>
              </div>
            </div>
          )}
          <KeyValue
            items={[
              { k: '연결', v: s.connection.type === 'wired' ? `유선 · ${wd?.port.toUpperCase()} · ${wd?.link} Mbps` : <Tag tone="green">{bandLabel[bandOf(w?.bss) ?? ''] ?? w?.bss}</Tag> },
              { k: '연결된 공유기', v: nodeName(s.connection.upstream_mac) },
              { k: 'MAC', v: <span className="mono">{s.mac}</span> },
              { k: 'IP 할당', v: s.info.type === 'static' ? '고정' : s.info.type === 'dhcp' ? 'DHCP' : s.info.type },
              ...(w ? [{ k: '연결 시간', v: formatDuration(w.duration) }] : []),
              {
                k: '누적 트래픽',
                v: (
                  <span className="num">
                    ↓ {formatBytes(w?.down_bytes ?? wd?.down_bytes)} · ↑ {formatBytes(w?.up_bytes ?? wd?.up_bytes)}
                  </span>
                ),
              },
            ]}
          />
          <div className="device-detail-links">
            <Link to={`/internet/dhcp?reserve=${encodeURIComponent(s.mac)}&ip=${encodeURIComponent(s.info.ip)}&name=${encodeURIComponent(stationName(s))}`}>
              이 기기에 IP 고정하기
            </Link>
            <Link to={`/services/wol?mac=${encodeURIComponent(s.mac)}&name=${encodeURIComponent(stationName(s))}`}>원격 켜기 등록</Link>
          </div>
        </div>
      )}
    </Drawer>
  )
}
