import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ActionButton, Page } from '../../components/patterns'
import { Button, ErrorNotice, Field, Notice, Section, Segmented, Skeleton, Status, TextInput } from '../../components/ui'
import { Term } from '../../components/Term'
import { toast } from '../../components/toast'
import { isValidIPv4 } from '../../lib/format'
import { StationPicker, intOrNull } from './shared'
import './services.css'

type ScanType = 'icmpping' | 'arpping' | 'tcpscan'

interface ScanParams {
  type: ScanType
  ip: string
  count?: number
  timeout?: number
  size?: number
  port?: { start: number; end: number }
}

interface Form {
  type: ScanType
  ip: string
  count: string
  timeout: string
  size: string
  portStart: string
  portEnd: string
}

const typeHint: Record<ScanType, string> = {
  icmpping: '기기에 핑(ICMP)을 보내 응답 시간과 손실을 봅니다. 방화벽이 핑을 막는 기기는 응답하지 않을 수 있습니다.',
  arpping: '같은 네트워크 안 기기에 ARP 요청을 보냅니다. 핑을 막는 기기도 대부분 응답합니다.',
  tcpscan: '기기에서 열려 있는 TCP 포트를 찾습니다. 범위가 넓으면 오래 걸립니다.',
}

function range(v: string, min: number, max: number, label: string): string | null {
  const n = intOrNull(v)
  if (n == null || n < min || n > max) return `${label}는 ${min}~${max} 사이로 입력하세요.`
  return null
}

function toForm(p?: ScanParams): Form {
  return {
    type: p?.type ?? 'icmpping',
    ip: p?.ip ?? '',
    count: String(p?.count || 3),
    timeout: String(p?.timeout || 5),
    size: String(p?.size || 100),
    portStart: p?.port?.start ? String(p.port.start) : '1',
    portEnd: p?.port?.end ? String(p.port.end) : '1024',
  }
}

function validate(f: Form): string | null {
  if (!isValidIPv4(f.ip.trim())) return '검사할 IP 주소를 입력하세요. 예: 192.168.0.20'
  if (f.type === 'icmpping') return range(f.count, 1, 100, '횟수') ?? range(f.size, 1, 65000, '크기')
  if (f.type === 'arpping') return range(f.count, 1, 100, '횟수') ?? range(f.timeout, 1, 60, '시간 제한')
  const e = range(f.portStart, 1, 65535, '시작 포트') ?? range(f.portEnd, 1, 65535, '끝 포트')
  if (e) return e
  if (Number(f.portStart) > Number(f.portEnd)) return '끝 포트가 시작 포트보다 작습니다.'
  return null
}

function toParams(f: Form): ScanParams {
  const ip = f.ip.trim()
  if (f.type === 'icmpping') return { type: 'icmpping', ip, count: Number(f.count), timeout: 5, size: Number(f.size) }
  if (f.type === 'arpping') return { type: 'arpping', ip, count: Number(f.count), timeout: Number(f.timeout) }
  return { type: 'tcpscan', ip, port: { start: Number(f.portStart), end: Number(f.portEnd) } }
}

export default function HostScan() {
  const qc = useQueryClient()
  const params = useRpc<ScanParams>('hostscan/params', undefined, { staleTime: Infinity })
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [stopping, setStopping] = useState(false)
  const running = useRpc<boolean>('hostscan/progressing', undefined, { refetchInterval: 1000, retry: false })
  const isRunning = running.data === true
  const log = useRpc<string>('hostscan/log/read', undefined, { refetchInterval: isRunning ? 1000 : false, retry: false })
  const wasRunning = useRef(false)
  const logRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    if (params.data && !form) setForm(toForm(params.data))
  }, [params.data, form])

  useEffect(() => {
    if (wasRunning.current && !isRunning) qc.invalidateQueries({ queryKey: ['rpc', 'hostscan/log/read'] })
    wasRunning.current = isRunning
  }, [isRunning, qc])

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [log.data])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))

  const start = async () => {
    if (!form) return
    const e = validate(form)
    setError(e)
    if (e) return
    setStarting(true)
    try {
      await rpc('hostscan/start', toParams(form))
      await qc.invalidateQueries({ queryKey: ['rpc', 'hostscan/progressing'] })
      qc.invalidateQueries({ queryKey: ['rpc', 'hostscan/log/read'] })
    } catch (err) {
      toast(describeError(err), 'bad')
    } finally {
      setStarting(false)
    }
  }

  const stop = async () => {
    setStopping(true)
    try {
      await rpc('hostscan/stop')
      await qc.invalidateQueries({ queryKey: ['rpc', 'hostscan/progressing'] })
    } catch (err) {
      toast(describeError(err), 'bad')
    } finally {
      setStopping(false)
    }
  }

  return (
    <Page
      title="네트워크 스캔"
      description={
        <>
          <Term k="hostScan">네트워크 스캔</Term>으로 집 안 기기가 응답하는지, 어떤 포트가 열려 있는지 공유기에서 직접 확인합니다.
        </>
      }
    >
      <Section title="검사 설정">
        {params.isLoading || !form ? (
          params.isError ? (
            <ErrorNotice error={params.error} onRetry={() => params.refetch()} />
          ) : (
            <Skeleton rows={5} />
          )
        ) : (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (!isRunning) start()
            }}
          >
            {error && <Notice tone="bad" title={error} />}
            <Field label="방식">
              <Segmented<ScanType>
                label="방식"
                value={form.type}
                onChange={(v) => set('type', v)}
                options={[
                  { value: 'icmpping', label: '핑' },
                  { value: 'arpping', label: 'ARP 핑' },
                  { value: 'tcpscan', label: 'TCP 포트 스캔' },
                ]}
              />
            </Field>
            <p className="cell-sub">{typeHint[form.type]}</p>
            <div className="form-row">
              <Field label={<Term k="ip">IP 주소</Term>}>
                <TextInput className="num" value={form.ip} onChange={(e) => set('ip', e.target.value.trim())} placeholder="192.168.0.20" />
              </Field>
              <Field label="접속 기기에서 고르기">
                <StationPicker need="ip" onPick={(s) => set('ip', s.info.ip)} />
              </Field>
            </div>
            {form.type !== 'tcpscan' ? (
              <div className="form-row">
                <Field label="횟수">
                  <TextInput inputMode="numeric" value={form.count} onChange={(e) => set('count', e.target.value)} suffix="번" />
                </Field>
                {form.type === 'icmpping' ? (
                  <Field label="크기">
                    <TextInput inputMode="numeric" value={form.size} onChange={(e) => set('size', e.target.value)} suffix="bytes" />
                  </Field>
                ) : (
                  <Field label="시간 제한">
                    <TextInput inputMode="numeric" value={form.timeout} onChange={(e) => set('timeout', e.target.value)} suffix="초" />
                  </Field>
                )}
              </div>
            ) : (
              <div className="form-row">
                <Field label={<Term k="port">시작 포트</Term>}>
                  <TextInput inputMode="numeric" value={form.portStart} onChange={(e) => set('portStart', e.target.value)} />
                </Field>
                <Field label="끝 포트">
                  <TextInput inputMode="numeric" value={form.portEnd} onChange={(e) => set('portEnd', e.target.value)} />
                </Field>
              </div>
            )}
            <div className="svc-actions">
              {isRunning ? (
                <Button type="button" tone="danger" busy={stopping} onClick={stop}>
                  중지
                </Button>
              ) : (
                <Button type="submit" tone="primary" busy={starting}>
                  검사 시작
                </Button>
              )}
            </div>
          </form>
        )}
      </Section>

      <Section
        title="결과"
        actions={
          <ActionButton
            label="결과 지우기"
            method="hostscan/log/clear"
            done="결과를 지웠습니다."
            onDone={() => qc.invalidateQueries({ queryKey: ['rpc', 'hostscan/log/read'] })}
          />
        }
      >
        <div className="svc-progress">
          {running.isError ? (
            <Status tone="warn">진행 상태를 읽지 못했습니다</Status>
          ) : isRunning ? (
            <Status tone="info">검사 중…</Status>
          ) : (
            <Status tone="idle">대기 중</Status>
          )}
        </div>
        {log.isError ? (
          <ErrorNotice error={log.error} onRetry={() => log.refetch()} />
        ) : (
          <pre ref={logRef} className="svc-log" aria-live="polite">
            {log.data?.trim() || '아직 결과가 없습니다. 검사 시작을 누르면 여기에 결과가 나옵니다.'}
          </pre>
        )}
      </Section>
    </Page>
  )
}
