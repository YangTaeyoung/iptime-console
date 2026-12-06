import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Page, SaveBar } from '../../components/patterns'
import { Button, Checkbox, Dialog, ErrorNotice, Field, Notice, Section, Select, Skeleton } from '../../components/ui'
import { toast } from '../../components/toast'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { Term } from '../../components/Term'
import './internet.css'
import { CONSOLE_HOST } from '../../lib/console'

interface IptvMode {
  name: string
  reboot: boolean
  port?: number[]
}

const modeLabel: Record<string, string> = {
  off: 'IPTV 사용 안 함',
  private: '사설 IP 할당 (IGMP Proxy) — SK브로드밴드, LG U+',
  public: '지정한 LAN 포트에 공인 IP 할당 — KT',
  macvlan: 'IPTV 셋톱박스 MAC 주소에 공인 IP 할당 — KT',
  scs: '공인 IP 할당(지정한 LAN 포트) — 서경',
  scsp: '사설 IP 할당(전체 포트) — 서경',
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x))

export default function Iptv() {
  const qc = useQueryClient()
  const modes = useRpc<IptvMode[]>('iptv/mode')
  const current = useRpc<string>('iptv/config')
  const ports = useRpc<number[]>('iptv/public/port')

  const [mode, setMode] = useState<string | undefined>(undefined)
  const [sel, setSel] = useState<number[]>([])
  const [asking, setAsking] = useState<ReactNode | null>(null)
  const [saving, setSaving] = useState(false)
  const [rebooting, setRebooting] = useState(false)

  useEffect(() => {
    if (current.data !== undefined) setMode(current.data)
  }, [current.data])
  useEffect(() => {
    if (ports.data) setSel(ports.data)
  }, [ports.data])

  if (modes.isLoading || current.isLoading || ports.isLoading) return <Page title="IPTV"><Skeleton rows={5} /></Page>
  const err = modes.error ?? current.error ?? ports.error
  if (err)
    return (
      <Page title="IPTV">
        <ErrorNotice
          error={err}
          onRetry={() => {
            modes.refetch()
            current.refetch()
            ports.refetch()
          }}
        />
      </Page>
    )

  const list = modes.data ?? []
  const target = list.find((m) => m.name === mode)
  const origin = list.find((m) => m.name === current.data)
  const portChoices = target?.port ?? []
  const portsUsed = portChoices.length > 0
  const dirty = mode !== current.data || (portsUsed && !sameSet(sel, ports.data ?? []))
  const needsReboot = dirty && !!(target?.reboot || origin?.reboot)
  const allPorts = portsUsed && portChoices.every((p) => sel.includes(p))

  const reset = () => {
    setMode(current.data)
    setSel(ports.data ?? [])
  }

  const save = async () => {
    if (!mode) return
    setSaving(true)
    try {
      if (portsUsed) await rpc('iptv/public/port', [...sel].sort((a, b) => a - b))
      await rpc('iptv/config', mode)
      if (needsReboot) {
        setRebooting(true)
      } else {
        toast('IPTV 설정을 저장했습니다.')
        await Promise.all(['iptv/config', 'iptv/public/port'].map((m) => qc.invalidateQueries({ queryKey: ['rpc', m] })))
      }
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setSaving(false)
    }
  }

  const trySave = () => {
    if (portsUsed && sel.length === 0) {
      toast('공인 IP 를 줄 LAN 포트를 하나 이상 고르세요.', 'bad')
      return
    }
    const parts: ReactNode[] = []
    if (needsReboot)
      parts.push(
        <p key="r">
          <strong>공유기가 재시작합니다.</strong> 1~2분 동안 집 안 모든 기기의 인터넷과 무선이 끊기고, 이 콘솔 접속도 끊겼다가 다시 연결됩니다.
        </p>,
      )
    if (allPorts)
      parts.push(
        <p key="a">
          모든 LAN 포트를 고르면 유선으로 연결한 기기는 공유기 내부망을 쓸 수 없습니다. 이 콘솔이 거치는 {CONSOLE_HOST}가 유선이면
          <strong> 콘솔에 다시 들어올 수 없습니다.</strong>
        </p>,
      )
    else if (portsUsed)
      parts.push(<p key="p">고른 포트(LAN {sel.join(', ')})에 꽂힌 기기는 내부망 대신 공인 IP 를 받습니다. 셋톱박스만 꽂혀 있는지 확인하세요.</p>)
    if (parts.length) setAsking(<>{parts}</>)
    else save()
  }

  if (rebooting)
    return (
      <Page title="IPTV">
        <Notice tone="warn" title="공유기가 재시작하고 있습니다">
          IPTV 설정을 적용하려고 공유기가 다시 켜집니다. 1~2분 뒤 이 화면을 새로 고치세요.
        </Notice>
      </Page>
    )

  return (
    <Page title="IPTV" description="IPTV 셋톱박스가 통신사 방식에 맞게 주소를 받도록 정합니다.">
      <Section title={<><Term k="iptv" /> 방식</>}>
        <form
          className="config-form"
          onSubmit={(e) => {
            e.preventDefault()
            trySave()
          }}
        >
          <Field label="방식" inline hint={target?.reboot ? '이 방식으로 바꾸거나 이 방식에서 바꾸면 공유기가 재시작합니다.' : undefined}>
            <Select
              value={mode ?? ''}
              onChange={(e) => setMode(e.target.value)}
              options={list.map((m) => ({ value: m.name, label: modeLabel[m.name] ?? m.name }))}
            />
          </Field>
          {portsUsed && (
            <Field label={<><Term k="publicIp">공인 IP</Term> 를 줄 <Term k="port" /></>} inline hint={<>셋톱박스를 꽂은 <Term k="lan" /> 포트만 고르세요.</>}>
              <div className="inet-checks">
                {portChoices.map((p) => (
                  <Checkbox
                    key={p}
                    checked={sel.includes(p)}
                    onChange={(v) => setSel((s) => (v ? [...s, p] : s.filter((x) => x !== p)))}
                    label={`LAN ${p}`}
                  />
                ))}
              </div>
            </Field>
          )}
          {mode === 'macvlan' && (
            <Notice tone="info" title={<>셋톱박스 <Term k="mac" />를 등록해야 합니다</>}>
              공인 IP 를 받을 셋톱박스는 <Link to="/routing/macvlan">가상 MAC</Link> 화면에서 추가하고 지웁니다.
            </Notice>
          )}
          {mode !== 'macvlan' && mode !== 'off' && (
            <Notice tone="info">이 방식에서는 가상 MAC(<Term k="macvlan">WAN용 MACVLAN</Term>) 기능이 꺼집니다.</Notice>
          )}
          <SaveBar dirty={dirty} saving={saving} onReset={reset} label={needsReboot ? '저장하고 재시작' : '저장'} />
        </form>
        <Dialog
          open={asking !== null}
          onClose={() => setAsking(null)}
          title="이 설정을 적용할까요?"
          tone="danger"
          actions={
            <>
              <Button onClick={() => setAsking(null)}>취소</Button>
              <Button
                tone="danger"
                onClick={() => {
                  setAsking(null)
                  save()
                }}
              >
                적용
              </Button>
            </>
          }
        >
          {asking}
        </Dialog>
      </Section>
    </Page>
  )
}
