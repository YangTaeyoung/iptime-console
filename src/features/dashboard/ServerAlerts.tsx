import { Link } from 'react-router-dom'
import type { ServerEvent } from '../../api/admin'
import { formatDuration } from '../../lib/format'
import { useDeviceLabels } from '../../lib/devices'

const WINDOW_MS = 48 * 3_600_000

const tone: Record<ServerEvent['type'], 'ok' | 'warn' | 'bad' | 'info'> = {
  new_device: 'info',
  node_down: 'bad',
  node_up: 'ok',
  wan_down: 'bad',
  wan_up: 'ok',
  internet_down: 'bad',
  internet_up: 'ok',
  backup_failed: 'warn',
}

/** 서버가 지켜본 최근 48시간의 변화(새 기기, 끊김·복구, 백업 실패) */
export function ServerAlerts({ events }: { events: ServerEvent[] | undefined }) {
  const { label } = useDeviceLabels()
  const recent = (events ?? []).filter((e) => Date.now() - Date.parse(e.at) < WINDOW_MS)
  if (!recent.length) return null

  const text = (e: ServerEvent) => {
    switch (e.type) {
      case 'new_device': {
        const l = label(e.mac ?? '', e.name)
        return (
          <>
            처음 보는 기기 <Link to={`/devices/${e.mac}`}>{l.name}</Link> 이(가) {e.node ? `${e.node}에 ` : ''}접속했습니다
          </>
        )
      }
      case 'node_down':
        return `${e.name} 연결이 끊겼습니다`
      case 'node_up':
        return `${e.name} 이(가) 다시 연결됐습니다`
      case 'wan_down':
        return '인터넷 선(WAN) 연결이 끊겼습니다'
      case 'wan_up':
        return '인터넷 선(WAN)이 다시 연결됐습니다'
      case 'internet_down':
        return '인터넷이 응답하지 않습니다'
      case 'internet_up':
        return `인터넷이 돌아왔습니다 (${formatDuration(e.seconds ?? 0)} 동안 끊김)`
      case 'backup_failed':
        return `설정 자동 백업에 실패했습니다: ${e.error ?? ''}`
    }
  }

  return (
    <section className="alerts" aria-labelledby="alerts-title">
      <div className="events-head">
        <h2 id="alerts-title">알림</h2>
        <Link to="/quality">인터넷 품질</Link>
      </div>
      <ol className="alert-list">
        {recent.slice(0, 6).map((e) => (
          <li key={`${e.at}-${e.type}-${e.mac ?? ''}`} className={`alert alert-${tone[e.type]}`}>
            <time className="num" dateTime={e.at}>
              {new Date(e.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}
            </time>
            <p>{text(e)}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
