import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ActionButton, ConfigForm, Page, useConfig } from '../../components/patterns'
import { Button, Dialog, ErrorNotice, Field, KeyValue, Notice, Section, Select, Skeleton, Status, Switch } from '../../components/ui'
import { Term } from '../../components/Term'
import { useRpc, useRpcWrite } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { formatNumber } from '../../lib/format'
import { toast } from '../../components/toast'
import { hourOptions } from './shared'
import './system.css'

interface SyslogEmail {
  daily_report: boolean
  hour: number
  clear_after_send: boolean
}

interface HistoryConfig {
  enable: boolean
  wan_speed?: number
}

type StorageType = 'usb' | 'memory'

interface HistoryStorage {
  storage_type: StorageType
  duration: number
  usb_supported: boolean
}

function SyslogActive() {
  const active = useRpc<boolean>('syslog/active')
  const max = useRpc<number>('syslog/max')
  const write = useRpcWrite<boolean>('syslog/active', { invalidate: ['syslog/active'] })
  if (active.isLoading) return <Skeleton rows={2} />
  if (active.isError) return <ErrorNotice error={active.error} onRetry={() => active.refetch()} />
  return (
    <>
      <Field label="시스템 로그 기록" inline hint="끄면 새 이벤트가 로그에 남지 않습니다. 대시보드의 이벤트 목록도 멈춥니다.">
        <Switch
          checked={!!active.data}
          disabled={write.isPending}
          onChange={(v) =>
            write.mutate(v, {
              onSuccess: () => toast(v ? '시스템 로그 기록을 켰습니다.' : '시스템 로그 기록을 껐습니다.'),
              onError: (e) => toast(describeError(e), 'bad'),
            })
          }
          label={active.data ? '기록 중' : '꺼짐'}
        />
      </Field>
      <KeyValue
        items={[
          { k: '최대 보관 건수', v: max.data != null ? <span className="num">{formatNumber(max.data)}건</span> : '—' },
          { k: '로그 보기', v: <Link to="/logs">시스템 로그 화면</Link> },
        ]}
      />
    </>
  )
}

function SyslogEmailForm() {
  const isSet = useRpc<boolean>('admin/email/is_set')
  const [asking, setAsking] = useState(false)
  const [sending, setSending] = useState(false)
  const cfg = useConfig<SyslogEmail>('syslog/email/config', {
    successMessage: '로그 메일 보고 설정을 저장했습니다.',
    toParams: (d) => {
      const p: Record<string, unknown> = { daily_report: d.daily_report }
      if (d.daily_report) p.hour = d.hour
      p.clear_after_send = d.clear_after_send
      return p
    },
  })

  if (isSet.isLoading) return <Skeleton rows={3} />
  if (isSet.data !== true)
    return (
      <Notice tone="info" title="관리자 이메일을 먼저 설정해야 합니다">
        로그를 메일로 받으려면 <Link to="/system/admin">관리자 계정</Link> 화면에서 메일 서버와 받는 주소를 먼저 정하세요.
      </Notice>
    )

  const send = async () => {
    setSending(true)
    try {
      const r = await rpc('syslog/email/send')
      if (r !== 'done') throw new Error('메일을 보내지 못했습니다. 관리자 이메일의 메일 서버 설정을 확인하세요.')
      toast('로그 메일을 보냈습니다.')
      setAsking(false)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <ConfigForm cfg={cfg}>
        {(d, c) => (
          <>
            <Field label="매일 보고" inline hint="최근 로그를 최대 5,000건까지 관리자 이메일로 보냅니다.">
              <div className="sys-row">
                <Switch checked={d.daily_report} onChange={(v) => c.set('daily_report', v)} label={d.daily_report ? '매일' : '보내지 않음'} />
                {d.daily_report && <Select value={d.hour} onChange={(e) => c.set('hour', Number(e.target.value))} options={hourOptions} aria-label="보내는 시각" />}
                {d.daily_report && <span className="sys-row-text">에 보냄</span>}
              </div>
            </Field>
            <Field label="보낸 뒤 로그 지우기" inline hint="켜면 메일을 보낸 로그는 공유기에서 지워집니다.">
              <Switch checked={d.clear_after_send} onChange={(v) => c.set('clear_after_send', v)} label={d.clear_after_send ? '지움' : '남겨 둠'} />
            </Field>
          </>
        )}
      </ConfigForm>
      <div className="sys-actions">
        <Button onClick={() => setAsking(true)}>지금 메일 보내기</Button>
      </div>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="로그 메일을 지금 보낼까요?"
        actions={
          <>
            <Button onClick={() => setAsking(false)}>취소</Button>
            <Button tone="primary" busy={sending} onClick={send}>
              보내기
            </Button>
          </>
        }
      >
        <p>최근 로그를 관리자 이메일의 받는 주소로 보냅니다. 메일 설정이 맞는지 확인할 때 쓰세요.</p>
        {cfg.original?.clear_after_send && <p>"보낸 뒤 로그 지우기"가 켜져 있어 보낸 로그는 공유기에서 지워집니다.</p>}
      </Dialog>
    </>
  )
}

const storageLabel: Record<StorageType, string> = { usb: 'USB 메모리', memory: '공유기 내부 메모리' }

function HistorySettings() {
  const config = useRpc<HistoryConfig>('historyd/config')
  const storage = useRpc<HistoryStorage>('historyd/storage')
  const setConfig = useRpcWrite<Partial<HistoryConfig>>('historyd/config', { invalidate: ['historyd/config'] })
  const [moving, setMoving] = useState<StorageType | null>(null)
  const [busy, setBusy] = useState(false)

  const changeStorage = async (type: StorageType, migrate: boolean) => {
    setBusy(true)
    try {
      await rpc('historyd/storage', migrate ? { storage_type: type, migrate: true } : { storage_type: type })
      toast(`연결 이력을 ${storageLabel[type]}에 저장합니다.`)
      setMoving(null)
      storage.refetch()
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  if (config.isLoading || storage.isLoading) return <Skeleton rows={3} />
  if (config.isError) return <ErrorNotice error={config.error} onRetry={() => config.refetch()} />
  const enabled = !!config.data?.enable
  const st = storage.data
  return (
    <>
      <Field label="연결 이력 수집" inline hint="기기별 연결·신호 세기·트래픽 기록을 모아 연결 이력 화면에 보여 줍니다.">
        <Switch
          checked={enabled}
          disabled={setConfig.isPending}
          onChange={(v) =>
            setConfig.mutate(
              { enable: v },
              {
                onSuccess: () => toast(v ? '연결 이력 수집을 켰습니다.' : '연결 이력 수집을 껐습니다.'),
                onError: (e) => toast(describeError(e), 'bad'),
              },
            )
          }
          label={enabled ? '수집 중' : '꺼짐'}
        />
      </Field>
      {st && (
        <div className={enabled ? undefined : 'sys-muted'} aria-disabled={!enabled}>
          <KeyValue
            items={[
              {
                k: '저장 위치',
                v: (
                  <span>
                    {storageLabel[st.storage_type] ?? st.storage_type} <span className="cell-sub num">최근 {st.duration}일 보관</span>
                  </span>
                ),
              },
            ]}
          />
          <div className="sys-actions">
            {st.usb_supported &&
              (st.storage_type === 'memory' ? (
                <Button disabled={!enabled || busy} onClick={() => setMoving('usb')}>
                  USB 메모리에 저장
                </Button>
              ) : (
                <Button disabled={!enabled || busy} onClick={() => changeStorage('memory', false)}>
                  내부 메모리에 저장
                </Button>
              ))}
            <ActionButton
              label="이력 데이터 지우기"
              tone="danger"
              method="historyd/clear"
              confirmTitle="연결 이력 데이터를 모두 지울까요?"
              confirmBody={<p>지금까지 모은 기기별 연결·신호·트래픽 기록이 모두 사라집니다. 되돌릴 수 없습니다.</p>}
              done="연결 이력 데이터를 지웠습니다."
              onDone={() => storage.refetch()}
            />
          </div>
        </div>
      )}
      <p className="field-hint">
        모은 기록은 <Link to="/history">연결 이력</Link> 화면에서 봅니다.
      </p>
      <Dialog
        open={moving !== null}
        onClose={() => setMoving(null)}
        title="기존 데이터를 USB 메모리로 옮길까요?"
        actions={
          <>
            <Button onClick={() => setMoving(null)}>취소</Button>
            <Button busy={busy} onClick={() => changeStorage('usb', false)}>
              새로 시작
            </Button>
            <Button tone="primary" busy={busy} onClick={() => changeStorage('usb', true)}>
              옮기기
            </Button>
          </>
        }
      >
        <p>"옮기기"는 내부 메모리에 모아 둔 기록을 USB 메모리로 옮깁니다. "새로 시작"은 USB 메모리에 빈 기록부터 모읍니다.</p>
        <p>USB 메모리가 공유기에 꽂혀 있어야 합니다.</p>
      </Dialog>
    </>
  )
}

export default function Logging() {
  const isSet = useRpc<boolean>('admin/email/is_set')
  return (
    <Page title="로그 · 알림" description="시스템 로그 기록과 메일 보고, 기기 연결 이력 수집을 정합니다.">
      <Section title={<Term k="syslog">시스템 로그</Term>}>
        <SyslogActive />
      </Section>
      <Section
        title="로그 메일 보고"
        description="시스템 로그를 관리자 이메일로 받습니다."
        actions={isSet.data ? <Status tone="ok">관리자 이메일 설정됨</Status> : undefined}
      >
        <SyslogEmailForm />
      </Section>
      <Section title="연결 이력 수집" description="연결 이력 화면에 쓰이는 기기별 기록을 모읍니다.">
        <HistorySettings />
      </Section>
    </Page>
  )
}
