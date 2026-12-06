import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { describeError, rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { Page } from '../../components/patterns'
import { Button, Empty, ErrorNotice, Notice, Section, Skeleton, Status, type StatusTone } from '../../components/ui'
import { toast } from '../../components/toast'
import { Term } from '../../components/Term'
import { BandTitle, MeshLockNotice, bandOrder, useMeshActive, type BandShow, type BssShow } from './shared'
import './wireless.css'

interface WpsStatus {
  band: string
  mode: string
  status: 'run' | 'success' | 'fail' | 'stop' | string
  timeout: number
}

const statusView: Record<string, { tone: StatusTone; text: string; body?: string }> = {
  run: { tone: 'info', text: '연결 기다리는 중', body: '연결할 기기에서 WPS 버튼을 누르세요.' },
  success: { tone: 'ok', text: '연결됨', body: '기기가 무선에 정상적으로 연결되었습니다.' },
  fail: { tone: 'bad', text: '연결 실패', body: 'WPS 로 연결할 기기를 찾지 못했습니다. 기기의 WPS 버튼을 누른 뒤 다시 시작하세요.' },
  stop: { tone: 'idle', text: '대기' },
}

export default function Wps() {
  const mesh = useMeshActive()
  const [fast, setFast] = useState(false)
  const q = useRpc<WpsStatus[]>('wireless/wps/info', undefined, { refetchInterval: fast ? 2_000 : 15_000 })
  const bandQ = useRpc<BandShow[]>('wireless/band/show')
  const bssQ = useRpc<BssShow[]>('wireless/bss/show')
  const running = (q.data ?? []).some((x) => x.status === 'run')

  useEffect(() => {
    setFast(running)
  }, [running])

  const list = [...(q.data ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band))

  return (
    <Page
      title="WPS"
      description="암호를 입력하지 않고, 공유기와 기기의 WPS 버튼으로 무선에 연결합니다. 프린터나 무선 중계기처럼 입력이 불편한 기기에 씁니다."
    >
      {mesh.active && <MeshLockNotice what="WPS 연결" />}
      <Section
        flush
        title={<Term k="wps">WPS 연결</Term>}
        description="‘연결 시작’을 누른 뒤 제한 시간 안에 연결할 기기의 WPS 버튼을 누르세요. 그동안은 누구든 WPS 버튼만으로 접속할 수 있으니 필요할 때만 켭니다."
      >
        {q.isLoading || mesh.loading ? (
          <Skeleton rows={3} />
        ) : q.isError ? (
          <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
        ) : !list.length ? (
          <Empty title="WPS 를 쓸 수 있는 대역이 없습니다.">무선을 켜면 여기에 대역별로 나타납니다.</Empty>
        ) : (
          <div className="wl-grid">
            {list.map((w) => (
              <WpsCell
                key={w.band}
                w={w}
                enabled={bandQ.data?.find((b) => b.band === w.band)?.wps ?? true}
                ssid={bssQ.data?.find((b) => b.bss === `${w.band}.1`)?.ssid}
                locked={!!mesh.active}
                onChanged={() => setFast(true)}
              />
            ))}
          </div>
        )}
      </Section>
    </Page>
  )
}

function WpsCell({
  w,
  enabled,
  ssid,
  locked,
  onChanged,
}: {
  w: WpsStatus
  enabled: boolean
  ssid: string | undefined
  locked: boolean
  onChanged: () => void
}) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const peak = useRef(0)
  if (w.status === 'run' && w.timeout > peak.current) peak.current = w.timeout
  if (w.status !== 'run') peak.current = 0
  const v = statusView[w.status] ?? { tone: 'idle' as StatusTone, text: w.status }

  const call = async (method: 'wireless/wps/start' | 'wireless/wps/stop') => {
    setBusy(true)
    try {
      await rpc(method, method === 'wireless/wps/start' ? { mode: 'ap', band: w.band } : w.band)
      onChanged()
      await qc.invalidateQueries({ queryKey: ['rpc', 'wireless/wps/info'] })
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wl-cell">
      <div className="wl-cell-head">
        <BandTitle band={w.band} />
        <Status tone={v.tone}>{v.text}</Status>
      </div>
      {ssid && <p className="wl-muted">“{ssid}” 에 연결됩니다.</p>}
      {w.status === 'run' ? (
        <>
          <p className="wl-wps-time" aria-live="polite">
            {w.timeout}
            <small className="wl-muted" style={{ fontSize: 'var(--t-m)' }}>
              초 남음
            </small>
          </p>
          <div className="wl-progress" aria-hidden>
            <span style={{ width: `${peak.current ? (w.timeout / peak.current) * 100 : 100}%` }} />
          </div>
        </>
      ) : null}
      {v.body && w.status !== 'stop' && (
        <Notice tone={w.status === 'fail' ? 'bad' : w.status === 'success' ? 'ok' : 'info'} title={v.body} />
      )}
      {!enabled && <p className="wl-muted">이 대역은 WPS 가 꺼져 있습니다.</p>}
      {!locked && (
        <div>
          {w.status === 'run' ? (
            <Button busy={busy} onClick={() => call('wireless/wps/stop')}>
              중지
            </Button>
          ) : (
            <Button tone="primary" busy={busy} disabled={!enabled} onClick={() => call('wireless/wps/start')}>
              연결 시작
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
