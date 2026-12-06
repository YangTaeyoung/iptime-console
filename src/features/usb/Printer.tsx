import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, Page } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Field, KeyValue, Notice, Section, Status, Switch, TextInput, type StatusTone } from '../../components/ui'
import { useServiceConfig } from './shared'

interface CupsdConfig {
  enable: boolean
  remote: boolean
  name: string
}

interface UsbInfo {
  device_list: {
    devname: string
    manufacturer?: string
    type: string
    printer?: { maxspoolsize?: number; spoolusage?: number; status?: string }
  }[]
}

const cupsStatus: Record<string, { tone: StatusTone; label: string }> = {
  STARTED: { tone: 'ok', label: '동작 중' },
  STOPPED: { tone: 'idle', label: '꺼짐' },
  TRYING: { tone: 'warn', label: '준비 중' },
  NOUSB: { tone: 'warn', label: '프린터 없음' },
}

export default function Printer() {
  const status = useRpc<string>('cupsd/status', undefined, { refetchInterval: 10_000 })
  const usb = useRpc<UsbInfo>('usb/show')
  const printers = (usb.data?.device_list ?? []).filter((d) => d.type === 'printer')
  const st = cupsStatus[status.data ?? ''] ?? { tone: 'idle' as const, label: status.data ?? '확인 중' }
  const cfg = useServiceConfig<CupsdConfig>({
    key: 'cupsd/config',
    service: 'cupsd',
    load: () => rpc<CupsdConfig>('cupsd/config'),
    save: (d) => rpc('cupsd/config', { enable: d.enable, remote: d.remote, name: d.name }),
    invalidate: ['cupsd/status'],
  })

  return (
    <Page title="프린터" description="공유기 USB 포트에 꽂은 프린터를 집 안 모든 컴퓨터가 네트워크 프린터로 씁니다.">
      <Section title={<>네트워크 프린터 서버 (<Term k="cups">CUPS</Term>)</>} actions={<Status tone={st.tone}>{st.label}</Status>}>
        {!usb.isLoading && printers.length === 0 && (
          <Notice tone="info" title="꽂힌 프린터가 없습니다">
            USB 프린터를 공유기에 꽂은 뒤 켜면 이 화면에 나타납니다.
          </Notice>
        )}
        <ConfigForm
          cfg={cfg}
          confirm={(d, o) => (d.enable && d.remote && !o.remote ? '외부 접속을 켜면 집 밖 인터넷에서도 이 프린터로 인쇄를 보낼 수 있게 됩니다.' : null)}
        >
          {(d, c) => (
            <>
              <Field label="사용" inline>
                <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
              </Field>
              <div className={d.enable ? '' : 'vu-dim'} aria-disabled={!d.enable}>
                <Field label="프린터 이름" hint="컴퓨터의 프린터 추가 화면에 보이는 이름입니다." inline htmlFor="cups-name" error={d.enable && !d.name?.trim() ? '프린터 이름을 입력하세요.' : undefined}>
                  <TextInput id="cups-name" value={d.name ?? ''} onChange={(e) => c.set('name', e.target.value)} />
                </Field>
                <Field label="외부(WAN) 접속" hint="보통은 끕니다." inline>
                  <Switch checked={d.remote} onChange={(v) => c.set('remote', v)} label={d.remote ? '허용' : '막음'} />
                </Field>
              </div>
            </>
          )}
        </ConfigForm>
      </Section>
      {printers.length > 0 && (
        <Section title="연결된 프린터">
          {printers.map((p) => (
            <KeyValue
              key={p.devname}
              items={[
                { k: '프린터', v: p.manufacturer || p.devname },
                { k: '상태', v: p.printer?.status ?? '—' },
                ...(p.printer?.maxspoolsize != null
                  ? [{ k: '인쇄 대기 공간', v: <span className="num">{p.printer.maxspoolsize}MB · 이보다 큰 문서는 인쇄되지 않습니다</span> }]
                  : []),
              ]}
            />
          ))}
        </Section>
      )}
    </Page>
  )
}
