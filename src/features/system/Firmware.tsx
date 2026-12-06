import { useEffect, useState } from 'react'
import { DataTable, Page } from '../../components/patterns'
import { Button, ErrorNotice, Field, KeyValue, Notice, Section, Segmented, Skeleton, Status } from '../../components/ui'
import { Icon } from '../../components/icons'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { formatBytes } from '../../lib/format'
import { FilePick, StrongConfirm, displayVersion } from './shared'
import './system.css'

interface FirmwareInfo {
  version: string
  build_date: string
  snapshot: string
  firmup_duration: number
  max_size: number
  recovery_utility: string
  reboot_on_invalid: boolean
}

type Stage = 'idle' | 'starting' | 'checking' | 'downloading' | 'waiting' | 'writing' | 'succeeded' | 'failed'

interface UpgradeStatus {
  stage: Stage
  downloading?: number | null
  failed?: 'download' | 'format' | 'version' | 'internal' | null
}

interface MeshNode {
  mac: string
  nickname?: string
  product_name?: string
  ip?: string
  version?: string
  latest_version?: string
}

const stageLabel: Record<Stage, string> = {
  idle: '대기 중',
  starting: '업그레이드 준비 중',
  checking: '펌웨어 검사 중',
  downloading: '펌웨어 다운로드 중',
  waiting: '펌웨어 적용 대기 중',
  writing: '펌웨어 쓰는 중',
  succeeded: '완료',
  failed: '실패',
}

const failLabel: Record<string, string> = {
  download: '펌웨어를 다운로드하지 못했습니다. 공유기의 인터넷 연결을 확인하고 다시 시도하세요.',
  format: '펌웨어 파일이 손상되었거나 이 공유기용이 아닙니다. 파일을 다시 받으세요.',
  version: '버전 정보를 받지 못했습니다. 잠시 뒤 다시 시도하세요.',
  internal: '공유기 내부 오류입니다. 공유기를 재시작한 뒤 다시 시도하세요.',
}

/** 파일 이름 "…_16_016.bin" → 16.016 */
function versionFromFileName(name: string): number | null {
  if (!name.toLowerCase().endsWith('.bin')) return null
  const m = /_(\d{1,2})_(\d{3})/.exec(name)
  return m ? Number(`${m[1]}.${m[2]}`) : null
}

type Phase = { kind: 'idle' } | { kind: 'starting' } | { kind: 'polling' } | { kind: 'writing'; until: number } | { kind: 'done' } | { kind: 'error'; message: string }

function useUpgrade(duration: number) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const status = useRpc<UpgradeStatus>('firmware/upgrade/status', undefined, {
    enabled: phase.kind === 'polling',
    refetchInterval: 1000,
    retry: false,
    gcTime: 0,
  })
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (phase.kind !== 'polling' || !status.data) return
    if (status.data.stage === 'writing') setPhase({ kind: 'writing', until: Date.now() + duration * 1000 })
    else if (status.data.stage === 'failed')
      setPhase({ kind: 'error', message: failLabel[status.data.failed ?? ''] ?? '업그레이드에 실패했습니다. 다시 시도하세요.' })
    else if (status.data.stage === 'succeeded') setPhase({ kind: 'done' })
  }, [phase.kind, status.data, duration])

  useEffect(() => {
    if (phase.kind !== 'writing') return
    const id = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= phase.until) setPhase({ kind: 'done' })
    }, 1000)
    return () => window.clearInterval(id)
  }, [phase])

  const begin = async (start: () => Promise<void>) => {
    setPhase({ kind: 'starting' })
    try {
      await rpc('session/update').catch(() => {})
      await start()
      setPhase({ kind: 'polling' })
    } catch (e) {
      setPhase({ kind: 'error', message: describeError(e) })
    }
  }

  const left = phase.kind === 'writing' ? Math.max(0, Math.ceil((phase.until - now) / 1000)) : 0
  return { phase, status: status.data, left, begin, reset: () => setPhase({ kind: 'idle' }) }
}

function Progress({ up, duration }: { up: ReturnType<typeof useUpgrade>; duration: number }) {
  const { phase, status, left } = up
  if (phase.kind === 'idle') return null
  if (phase.kind === 'error')
    return (
      <Notice tone="bad" title="업그레이드하지 못했습니다">
        <p>{phase.message}</p>
        <Button size="s" className="mt-2" onClick={up.reset}>
          닫기
        </Button>
      </Notice>
    )
  if (phase.kind === 'done')
    return (
      <Notice tone="ok" title="펌웨어 업그레이드가 끝났습니다">
        <p>공유기가 새 펌웨어로 다시 시작했습니다. 로그인이 풀렸을 수 있으니 다시 접속하세요.</p>
        <Button size="s" tone="primary" className="mt-2" onClick={() => window.location.reload()}>
          <Icon name="refresh" />
          다시 접속
        </Button>
      </Notice>
    )
  const stage: Stage = phase.kind === 'writing' ? 'writing' : (status?.stage ?? 'starting')
  const pct =
    phase.kind === 'writing'
      ? Math.round(((duration - left) / Math.max(1, duration)) * 100)
      : stage === 'downloading' && typeof status?.downloading === 'number'
        ? status.downloading
        : null
  return (
    <Notice tone="warn" title="업그레이드 중입니다. 공유기 전원을 끄거나 케이블을 뽑지 마세요.">
      <div className="sys-progress" role="status" aria-live="polite">
        <div className="sys-progress-label">
          <span>{stageLabel[stage]}</span>
          <span className="num">{phase.kind === 'writing' ? `남은 시간 약 ${left}초` : pct != null ? `${pct}%` : ''}</span>
        </div>
        <div className="sys-progress-track">
          <div className="sys-progress-fill" style={{ width: `${pct ?? 4}%` }} />
        </div>
      </div>
      <p>업그레이드하는 동안 인터넷과 이 콘솔 접속이 끊깁니다. 끝나면 이 화면에서 안내합니다.</p>
    </Notice>
  )
}

function UpgradeSection({ info }: { info: FirmwareInfo }) {
  const current = Number(info.version)
  const latest = useRpc<string>('firmware/version/latest', undefined, { staleTime: 5 * 60_000, retry: false })
  const latestNum = latest.data ? Number(latest.data) : 0
  const hasNew = Number.isFinite(latestNum) && latestNum > current
  const [method, setMethod] = useState<'online' | 'file'>('online')
  const [file, setFile] = useState<File | null>(null)
  const [asking, setAsking] = useState(false)
  const up = useUpgrade(info.firmup_duration || 120)
  const busy = up.phase.kind !== 'idle' && up.phase.kind !== 'error'

  const fileVer = file ? versionFromFileName(file.name) : null
  const fileError = !file
    ? null
    : file.size > info.max_size
      ? `펌웨어 파일이 너무 큽니다. 최대 ${formatBytes(info.max_size)} 까지 올릴 수 있습니다.`
      : fileVer != null && fileVer < 14
        ? `${displayVersion(fileVer.toFixed(3))} 버전으로는 내릴 수 없습니다.`
        : null
  const downgradeReset = fileVer != null && fileVer >= 14 && fileVer < 14.9

  const startOnline = () =>
    up.begin(async () => {
      await rpc('firmware/upgrade/prepare', { method: 'auto' })
      await rpc('session/update').catch(() => {})
      await rpc('firmware/upgrade/online')
    })

  const startFile = () =>
    up.begin(async () => {
      if (!file) throw new Error('펌웨어 파일을 고르세요.')
      await rpc('firmware/upgrade/prepare', { method: 'manual' })
      const send = () => {
        const body = new FormData()
        body.append('file', new File([file], 'upgrade', { type: 'application/octet-stream' }))
        return fetch('/cgi/firmware.cgi', { method: 'POST', body, credentials: 'same-origin' })
      }
      let res = await send()
      if (res.status === 503) {
        await new Promise((r) => setTimeout(r, 1000))
        res = await send()
      }
      if (res.status !== 200) throw new Error(`펌웨어 파일을 올리지 못했습니다(HTTP ${res.status}). 잠시 뒤 다시 시도하세요.`)
    })

  return (
    <>
      <Field label="업그레이드 방법" inline>
        <Segmented<'online' | 'file'>
          label="업그레이드 방법"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'online', label: '온라인 자동' },
            { value: 'file', label: '파일 올리기' },
          ]}
        />
      </Field>
      {method === 'online' ? (
        <Field
          label="최신 펌웨어"
          inline
          hint={latest.isError ? '최신 펌웨어를 확인하지 못했습니다. 공유기의 인터넷 연결을 확인한 뒤 다시 확인하세요.' : undefined}
        >
          <div className="sys-row">
            {latest.isLoading || latest.isFetching ? (
              <span className="sys-row-text">확인 중…</span>
            ) : latest.data ? (
              hasNew ? (
                <Status tone="warn">새 펌웨어 {displayVersion(latest.data)} 있음</Status>
              ) : (
                <Status tone="ok">최신 펌웨어 사용 중</Status>
              )
            ) : (
              <Status tone="idle">알 수 없음</Status>
            )}
            <Button size="s" onClick={() => latest.refetch()} busy={latest.isFetching} disabled={busy}>
              <Icon name="refresh" />
              다시 확인
            </Button>
          </div>
        </Field>
      ) : (
        <Field
          label="펌웨어 파일"
          inline
          error={fileError ?? undefined}
          hint={`ipTIME 홈페이지에서 이 공유기(AX3000M)용 .bin 파일을 받아 고르세요. 최대 ${formatBytes(info.max_size)}.`}
        >
          <FilePick accept=".bin" file={file} onPick={setFile} label="파일 고르기" />
        </Field>
      )}
      <div className="sys-actions">
        <Button
          tone="danger"
          disabled={busy || (method === 'online' ? !hasNew : !file || !!fileError)}
          onClick={() => setAsking(true)}
        >
          {method === 'online' ? '온라인 업그레이드' : '파일로 업그레이드'}
        </Button>
      </div>
      <Progress up={up} duration={info.firmup_duration || 120} />
      <StrongConfirm
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          if (method === 'online') startOnline()
          else startFile()
        }}
        title="펌웨어를 업그레이드할까요?"
        actionLabel="업그레이드 시작"
        ack="업그레이드가 끝날 때까지 공유기 전원을 끄거나 케이블을 뽑지 않겠습니다."
        phrase={downgradeReset ? '초기화' : undefined}
      >
        <p>
          {displayVersion(info.version)} →{' '}
          <strong>{method === 'online' ? displayVersion(latest.data) : fileVer != null ? displayVersion(fileVer.toFixed(3)) : file?.name}</strong>
        </p>
        <p>
          업그레이드하는 동안(약 <span className="num">{Math.ceil((info.firmup_duration || 120) / 60)}</span>분 이상) 집 안 모든 기기의 인터넷과 이 콘솔
          접속이 끊깁니다.
        </p>
        <p>도중에 전원이 꺼지면 공유기가 켜지지 않을 수 있고, 그때는 PC용 펌웨어 복구 프로그램으로 살려야 합니다.</p>
        {downgradeReset && (
          <p>
            <strong>이 버전으로 내리면 모든 설정이 공장 초기값으로 돌아갑니다.</strong> 먼저 백업·재시작 화면에서 설정을 백업하세요.
          </p>
        )}
      </StrongConfirm>
    </>
  )
}

function MeshFirmware() {
  const q = useRpc<{ controller?: MeshNode[]; agent?: MeshNode[] }>('easymesh/show/agent')
  if (q.isLoading) return <Skeleton rows={3} />
  if (q.isError) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
  const rows = [...(q.data?.controller ?? []).map((n) => ({ ...n, role: '메인' })), ...(q.data?.agent ?? []).map((n) => ({ ...n, role: '에이전트' }))]
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.mac}
      empty={<p className="field-hint">EasyMesh 로 연결된 공유기가 없습니다. EasyMesh 화면에서 에이전트를 추가하면 여기에 나옵니다.</p>}
      columns={[
        {
          key: 'name',
          header: '공유기',
          render: (r) => (
            <>
              <span className="cell-main">{r.nickname || r.product_name || r.mac}</span>
              <span className="cell-sub">
                {r.role} · {r.product_name ?? '—'}
              </span>
            </>
          ),
        },
        { key: 'ip', header: 'IP 주소', render: (r) => <span className="num">{r.ip ?? '—'}</span> },
        { key: 'ver', header: '펌웨어', render: (r) => <span className="num">{displayVersion(r.version)}</span> },
        {
          key: 'latest',
          header: '최신 여부',
          render: (r) =>
            !r.latest_version ? (
              <Status tone="idle">알 수 없음</Status>
            ) : Number(r.latest_version) > Number(r.version) ? (
              <Status tone="warn">{displayVersion(r.latest_version)} 있음</Status>
            ) : (
              <Status tone="ok">최신</Status>
            ),
        },
      ]}
    />
  )
}

export default function Firmware() {
  const info = useRpc<FirmwareInfo>('firmware/info')
  return (
    <Page title="펌웨어" description="공유기 펌웨어 버전을 확인하고 업그레이드합니다.">
      <Section title={<>현재 <Term k="firmware">펌웨어</Term></>}>
        {info.isLoading ? (
          <Skeleton rows={3} />
        ) : info.isError ? (
          <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
        ) : (
          <KeyValue
            items={[
              { k: '펌웨어 버전', v: <span className="num">{displayVersion(info.data?.version)}</span> },
              { k: '만든 날', v: <span className="num">{info.data?.build_date ?? '—'}</span> },
            ]}
          />
        )}
      </Section>
      <Section title="업그레이드" description="업그레이드하는 동안 공유기를 쓸 수 없습니다. 집 안 사람들이 인터넷을 쓰지 않을 때 하세요.">
        {info.data ? <UpgradeSection info={info.data} /> : info.isLoading ? <Skeleton rows={3} /> : <p className="field-hint">현재 펌웨어 정보를 먼저 불러와야 합니다.</p>}
      </Section>
      <Section title={<><Term k="mesh">EasyMesh</Term> 공유기 펌웨어</>} description="메시로 묶인 공유기들의 펌웨어 버전입니다. 에이전트 업그레이드는 EasyMesh 화면이나 각 공유기에서 합니다.">
        <MeshFirmware />
      </Section>
    </Page>
  )
}
