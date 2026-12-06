import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfigForm, DataTable, Page, useConfig, type Column } from '../../components/patterns'
import { Button, Checkbox, Dialog, Empty, ErrorNotice, Field, Notice, Section, Select, Skeleton, Switch } from '../../components/ui'
import { AdminError, admin } from '../../api/admin'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { ERR_CONFLICT, RpcError, describeError, rpc } from '../../api/rpc'
import type { ProductInfo } from '../../api/types'
import { toast } from '../../components/toast'
import { FilePick, RestartWait, StrongConfirm, downloadBase64, fileStamp, fileToBase64, hourOptions, minuteOptions } from './shared'
import './system.css'
import { CONSOLE_HOST } from '../../lib/console'

type Day = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat'

interface AutoReboot {
  run: boolean
  hour: number
  min: number
  days: Day[]
}

const dayOptions: { value: Day; label: string }[] = [
  { value: 'Mon', label: '월' },
  { value: 'Tue', label: '화' },
  { value: 'Wed', label: '수' },
  { value: 'Thu', label: '목' },
  { value: 'Fri', label: '금' },
  { value: 'Sat', label: '토' },
  { value: 'Sun', label: '일' },
]

const CONSOLE_PATH = `${CONSOLE_HOST} → 공유기`

function modelOf(p: ProductInfo | undefined): string {
  if (!p?.name) return 'AX3000M'
  return p.name.split('ipTIME ').pop()?.trim() || 'AX3000M'
}

type Busy = null | 'backup' | 'restore' | 'reset' | 'reboot'

function MaintenanceActions() {
  const product = useRpc<ProductInfo & { reboot_period?: number }>('product/info')
  const model = modelOf(product.data)
  const rebootSec = product.data?.reboot_period ?? 90
  const [busy, setBusy] = useState<Busy>(null)
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [ask, setAsk] = useState<null | 'restore' | 'reset' | 'reboot'>(null)
  const [waiting, setWaiting] = useState<null | { title: string; body: string; seconds: number }>(null)

  const backup = async () => {
    setBusy('backup')
    try {
      const data = await rpc<string>('config/backup')
      if (!data) throw new Error('공유기가 백업 파일을 주지 않았습니다. 잠시 뒤 다시 시도하세요.')
      downloadBase64(`Backup_${model}_${fileStamp()}.config`, data)
      toast('설정 백업 파일을 다운로드했습니다.')
    } catch (e) {
      if (e instanceof RpcError && e.code === ERR_CONFLICT) toast('백업할 설정이 없습니다(초기화 상태). 공유기를 먼저 설정하세요.', 'bad')
      else toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const restore = async () => {
    if (!restoreFile) return
    setBusy('restore')
    try {
      const r = await rpc('config/restore', { filename: restoreFile.name, data: await fileToBase64(restoreFile) })
      if (r == null) throw new Error('설정 복구 파일이 손상되었거나 이 공유기용이 아닙니다.')
      setAsk(null)
      setRestoreFile(null)
      setWaiting({ title: '설정을 복구했습니다. 공유기가 다시 시작하는 중입니다.', body: '복구한 설정에 따라 관리자 계정과 내부 주소가 바뀌었을 수 있습니다.', seconds: rebootSec })
    } catch (e) {
      setAsk(null)
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const reset = async () => {
    setBusy('reset')
    try {
      await rpc('config/reset')
      setAsk(null)
      setWaiting({
        title: '공장 초기화를 시작했습니다.',
        body: '공유기가 초기값으로 다시 시작합니다. 관리자 계정·무선 이름·내부 주소가 모두 초기값이 되므로 이 콘솔로는 다시 들어오지 못할 수 있습니다.',
        seconds: rebootSec,
      })
    } catch (e) {
      setAsk(null)
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const reboot = async () => {
    setBusy('reboot')
    try {
      await rpc('reboot/now')
      setAsk(null)
      setWaiting({ title: '공유기를 다시 시작하는 중입니다.', body: '다시 켜지는 동안 집 안 인터넷과 이 콘솔 접속이 끊깁니다.', seconds: rebootSec })
    } catch (e) {
      setAsk(null)
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  if (waiting)
    return (
      <RestartWait seconds={waiting.seconds} title={waiting.title}>
        <p>{waiting.body}</p>
      </RestartWait>
    )

  return (
    <>
      <div className="sys-cells">
        <div className="sys-cell">
          <div>
            <h3>설정 백업</h3>
            <p>지금 설정을 파일로 다운로드합니다. 펌웨어를 바꾸거나 초기화하기 전에 꼭 백업해 두세요.</p>
          </div>
          <div>
            <Button busy={busy === 'backup'} onClick={backup}>
              백업 파일 다운로드
            </Button>
          </div>
        </div>
        <div className="sys-cell">
          <div>
            <h3>설정 복구</h3>
            <p>백업 파일(.config)로 설정을 되돌립니다. 복구가 끝나면 공유기가 다시 시작합니다.</p>
          </div>
          <div className="form-stack">
            <FilePick accept=".config,.cfg" file={restoreFile} onPick={setRestoreFile} label="백업 파일 고르기" />
            <div>
              <Button tone="danger" disabled={!restoreFile} onClick={() => setAsk('restore')}>
                복구
              </Button>
            </div>
          </div>
        </div>
        <div className="sys-cell">
          <div>
            <h3>지금 재시작</h3>
            <p>공유기를 바로 껐다 켭니다. 약 {rebootSec}초 동안 인터넷이 끊깁니다.</p>
          </div>
          <div>
            <Button tone="danger" onClick={() => setAsk('reboot')}>
              재시작
            </Button>
          </div>
        </div>
        <div className="sys-cell sys-cell-danger">
          <div>
            <h3>공장 초기화</h3>
            <p>모든 설정을 지우고 처음 산 상태로 되돌립니다. 되돌릴 수 없습니다.</p>
          </div>
          <div>
            <Button tone="danger" onClick={() => setAsk('reset')}>
              공장 초기화
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={ask === 'reboot'}
        onClose={() => setAsk(null)}
        title="공유기를 재시작할까요?"
        tone="danger"
        actions={
          <>
            <Button onClick={() => setAsk(null)}>취소</Button>
            <Button tone="danger" busy={busy === 'reboot'} onClick={reboot}>
              재시작
            </Button>
          </>
        }
      >
        <p>다시 켜지는 약 {rebootSec}초 동안 집 안 모든 기기의 인터넷과 이 콘솔 접속이 끊깁니다.</p>
      </Dialog>

      <StrongConfirm
        open={ask === 'restore'}
        onClose={() => setAsk(null)}
        onConfirm={restore}
        busy={busy === 'restore'}
        title="이 파일로 설정을 복구할까요?"
        actionLabel="복구하고 재시작"
        ack="복구한 설정에 따라 관리자 계정과 내부 주소가 바뀌어 이 콘솔 접속이 끊길 수 있다는 것을 압니다."
      >
        <p>
          파일: <strong className="mono">{restoreFile?.name}</strong>
        </p>
        <p>지금 설정은 모두 파일 내용으로 바뀌고 공유기가 다시 시작합니다.</p>
        <p>
          이 콘솔은 {CONSOLE_PATH} 경로로 들어옵니다. 파일의 내부 주소 대역이 192.168.0.x 가 아니면 다시 시작한 뒤 밖에서 들어올 수 없습니다.
        </p>
      </StrongConfirm>

      <StrongConfirm
        open={ask === 'reset'}
        onClose={() => setAsk(null)}
        onConfirm={reset}
        busy={busy === 'reset'}
        title="공장 초기화할까요?"
        actionLabel="공장 초기화"
        phrase={model}
      >
        <p>
          <strong>모든 설정이 지워집니다.</strong> 관리자 계정, 무선 이름과 비밀번호, 포트포워드, 주소 예약, EasyMesh 구성이 모두 처음 상태로 돌아갑니다.
        </p>
        <p>
          초기화가 끝나면 이 콘솔({CONSOLE_PATH})로는 들어올 수 없습니다. 집 안에서 공유기에 직접 연결해 처음부터 다시 설정해야 합니다.
        </p>
        <p>먼저 위의 "백업 파일 다운로드"로 설정을 백업해 두세요.</p>
      </StrongConfirm>
    </>
  )
}

function RebootTimer() {
  const mesh = useRpc<{ global?: { enable?: boolean } }>('easymesh/config')
  const meshOn = mesh.data?.global?.enable === true
  const cfg = useConfig<AutoReboot>('reboot/timer', {
    successMessage: '자동 재시작 설정을 저장했습니다.',
    toParams: (d) => {
      if (d.run && d.days.length === 0) throw new Error('재시작할 요일을 하나 이상 고르세요.')
      return { run: d.run, hour: d.hour, min: d.min, days: d.days }
    },
  })
  const { query, draft, setDraft } = cfg
  useEffect(() => {
    if (query.data === null && draft === null) setDraft({ run: false, hour: 4, min: 0, days: [] })
    else if (draft && !Array.isArray(draft.days)) setDraft({ ...draft, days: [] })
  }, [query.data, draft, setDraft])
  if (mesh.isLoading) return null
  if (meshOn)
    return (
      <Notice tone="info" title={<><Term k="mesh">EasyMesh</Term> 를 쓰는 중이라 자동 재시작은 EasyMesh 설정에서 정합니다</>}>
        메인 공유기와 에이전트를 함께 재시작하도록 <Link to="/wireless/mesh">EasyMesh</Link> 화면의 고급 설정에서 자동 재시작을 정하세요.
      </Notice>
    )
  return (
    <ConfigForm cfg={cfg}>
      {(d, c) => !d || !Array.isArray(d.days) ? null : (
        <>
          <Field label="자동 재시작" inline hint="정한 요일·시각마다 공유기를 껐다 켭니다. 약 1~2분 인터넷이 끊깁니다.">
            <Switch checked={d.run} onChange={(v) => c.set('run', v)} label={d.run ? '사용' : '사용 안 함'} />
          </Field>
          {d.run && (
            <>
              <Field label="요일" inline error={d.days.length === 0 ? '요일을 하나 이상 고르세요.' : undefined}>
                <div className="sys-days">
                  {dayOptions.map((o) => (
                    <Checkbox
                      key={o.value}
                      label={o.label}
                      checked={d.days.includes(o.value)}
                      onChange={(on) => c.set('days', on ? [...d.days, o.value] : d.days.filter((x) => x !== o.value))}
                    />
                  ))}
                </div>
              </Field>
              <Field label="시각" inline hint="사람들이 인터넷을 쓰지 않는 새벽 시간을 권합니다.">
                <div className="sys-row">
                  <Select value={d.hour} onChange={(e) => c.set('hour', Number(e.target.value))} options={hourOptions} aria-label="시" />
                  <Select value={d.min} onChange={(e) => c.set('min', Number(e.target.value))} options={minuteOptions} aria-label="분" />
                </div>
              </Field>
            </>
          )}
        </>
      )}
    </ConfigForm>
  )
}

interface BackupList {
  backups: string[]
  enabled: boolean
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

function backupDay(name: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(name)
  if (!m) return name
  const wd = WEEKDAY[new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`).getUTCDay()]
  return `${m[1]}년 ${+m[2]}월 ${+m[3]}일 (${wd})`
}

async function downloadBackup(name: string) {
  const res = await fetch(`/mcp-admin/backups/${encodeURIComponent(name)}`, { credentials: 'same-origin' })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new AdminError(res.status, body.error ?? `MCP 서버 오류 (HTTP ${res.status})`)
  }
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function AutoBackups() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['admin', 'backups'], queryFn: () => admin<BackupList>('/backups'), retry: false })
  const [downloading, setDownloading] = useState<string | null>(null)
  const now = useMutation({
    mutationFn: () => admin<{ name: string }>('/backups', { method: 'POST' }),
    onSuccess: (r) => {
      toast(`설정을 백업했습니다(${r.name}).`)
      qc.invalidateQueries({ queryKey: ['admin', 'backups'] })
    },
    onError: (e) => {
      if (e instanceof AdminError && e.status === 409) toast('서버에 공유기 계정이 없어 백업할 수 없습니다. 서버의 mcp.env 에 ROUTER_ID 와 ROUTER_PW 를 넣어야 합니다.', 'bad')
      else toast(e instanceof Error ? e.message : String(e), 'bad')
    },
  })

  const download = async (name: string) => {
    setDownloading(name)
    try {
      await downloadBackup(name)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'bad')
    } finally {
      setDownloading(null)
    }
  }

  const columns: Column<string>[] = [
    { key: 'date', header: '날짜', render: (n) => backupDay(n) },
    { key: 'file', header: '파일', render: (n) => <span className="mono">{n}</span> },
    {
      key: 'get',
      header: '',
      align: 'right',
      render: (n) => (
        <Button size="s" busy={downloading === n} onClick={() => download(n)}>
          다운로드
        </Button>
      ),
    },
  ]

  if (list.isLoading) return <Skeleton rows={4} />
  if (list.error) return <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
  const data = list.data
  if (!data) return null

  return (
    <div className="form-stack">
      <Notice tone="warn" title="백업 파일에는 공유기 관리자 계정과 무선 비밀번호 같은 정보가 들어 있습니다">
        <p>다운로드한 파일은 남과 공유하지 말고 안전한 곳에 보관하세요.</p>
      </Notice>
      {!data.enabled && (
        <Notice tone="info" title="자동 백업이 꺼져 있습니다">
          <p>서버가 지금은 매일 백업을 하지 않습니다. 서버에 공유기 계정(mcp.env 의 ROUTER_ID·ROUTER_PW)이 있어야 백업할 수 있습니다. 이미 만들어 둔 파일은 아래에서 받을 수 있습니다.</p>
        </Notice>
      )}
      <div className="sys-actions">
        <Button busy={now.isPending} disabled={!data.enabled} onClick={() => now.mutate()}>
          지금 백업
        </Button>
      </div>
      <DataTable
        rows={data.backups}
        columns={columns}
        rowKey={(n) => n}
        empty={<Empty title="아직 저장된 백업이 없습니다">{data.enabled ? '하루 안에 첫 백업이 만들어집니다. 지금 바로 만들려면 "지금 백업"을 누르세요.' : undefined}</Empty>}
      />
    </div>
  )
}

export default function Maintenance() {
  return (
    <Page title="백업 · 재시작" description="설정을 파일로 백업·복구하고, 공유기를 재시작하거나 초기화합니다.">
      <Section title="설정 관리와 재시작">
        <MaintenanceActions />
      </Section>
      <Section title="자동 백업" description="이 콘솔의 서버가 하루에 한 번 공유기 설정을 백업해 30일 동안 보관합니다.">
        <AutoBackups />
      </Section>
      <Section title="자동 재시작" description="정해진 시각마다 공유기를 재시작해 오래 켜 둔 상태를 정리합니다.">
        <RebootTimer />
      </Section>
    </Page>
  )
}
