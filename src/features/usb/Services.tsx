import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ConfigForm, CrudList, Page, type Column } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Checkbox, Empty, Field, Section, Select, Switch, TextInput } from '../../components/ui'
import { ServiceStatusMark, useInvalidate, useServiceConfig, useServiceStatus } from './shared'

interface SambaConfig {
  enable: boolean
  name: string
  workgroup: string
  protocol: ('smb1' | 'smb2')[]
  network_trash: boolean
  remote_access: boolean
  remote_port: number
}

interface FtpConfig {
  enable: boolean
  port: { ftp: number; http: number }
  charset: string
  anonymous: boolean
  passive_port: { min: number; max: number }
}

const CHARSETS = ['AUTO', 'UTF-8', 'EUC-KR', 'GB2312', 'BIG-5']

function num(v: string): number {
  const n = parseInt(v.replace(/\D/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

function validPort(n: number) {
  return n >= 1 && n <= 65535
}

export default function Services() {
  return (
    <Page title="파일 공유" description="USB 디스크를 집 안 컴퓨터나 외부에서 파일로 여는 방법입니다. 들어올 사람의 계정은 ‘사용자 계정’ 화면에서 만듭니다.">
      <SambaSection />
      <FtpSection />
      <FtpAlgSection />
    </Page>
  )
}

function SambaSection() {
  const status = useServiceStatus('samba')
  const cfg = useServiceConfig<SambaConfig>({
    key: 'samba/config',
    service: 'samba',
    load: () => rpc<SambaConfig>('samba/config'),
    save: (d) => rpc('samba/config', d),
  })
  return (
    <Section title={<>윈도우 파일 공유 (<Term k="samba">SMB</Term>)</>} description="Windows 탐색기·Mac Finder 에서 네트워크 드라이브로 엽니다." actions={<ServiceStatusMark status={status} />}>
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) =>
          d.enable && d.remote_access && !o.remote_access
            ? `인터넷 쪽에서도 ${d.remote_port} 포트로 파일 공유에 들어올 수 있게 됩니다. 계정 암호가 약하면 디스크의 파일이 외부에 드러날 수 있습니다.`
            : null
        }
      >
        {(d, c) => (
          <>
            <Field label="사용" inline>
              <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.enable ? '' : 'vu-dim'} aria-disabled={!d.enable}>
              <Field label="서버 이름" hint="네트워크에서 보이는 이름입니다." inline htmlFor="smb-name">
                <TextInput id="smb-name" value={d.name} onChange={(e) => c.set('name', e.target.value)} />
              </Field>
              <Field label="작업 그룹" inline htmlFor="smb-wg">
                <TextInput id="smb-wg" value={d.workgroup} onChange={(e) => c.set('workgroup', e.target.value)} />
              </Field>
              <Field label="프로토콜" hint="SMB1 은 오래된 기기용이며 보안이 약합니다. 필요할 때만 켜세요." inline>
                <div className="vu-check-list">
                  {(['smb2', 'smb1'] as const).map((p) => (
                    <Checkbox
                      key={p}
                      checked={d.protocol.includes(p)}
                      onChange={(v) => c.set('protocol', v ? [...d.protocol.filter((x) => x !== p), p].sort() : d.protocol.filter((x) => x !== p))}
                      label={p === 'smb2' ? 'SMB2 / SMB3' : 'SMB1'}
                    />
                  ))}
                </div>
              </Field>
              <Field label="휴지통" hint="지운 파일을 ‘Network Trashes Folder’ 에 잠시 남겨 둡니다." inline>
                <Switch checked={d.network_trash} onChange={(v) => c.set('network_trash', v)} label={d.network_trash ? '사용' : '사용 안 함'} />
              </Field>
              <Field label="외부(WAN) 접속" hint="켜면 집 밖 인터넷에서도 들어올 수 있습니다." inline>
                <Switch checked={d.remote_access} onChange={(v) => c.set('remote_access', v)} label={d.remote_access ? '허용' : '막음'} />
              </Field>
              {d.remote_access && (
                <Field label={<>외부 <Term k="port">포트</Term></>} inline htmlFor="smb-port" error={validPort(d.remote_port) ? undefined : '1~65535 사이로 입력하세요.'}>
                  <TextInput id="smb-port" inputMode="numeric" className="num" value={d.remote_port ? String(d.remote_port) : ''} onChange={(e) => c.set('remote_port', num(e.target.value))} />
                </Field>
              )}
            </div>
          </>
        )}
      </ConfigForm>
    </Section>
  )
}

function FtpSection() {
  const status = useServiceStatus('ftp')
  const cfg = useServiceConfig<FtpConfig>({
    key: 'ftp/config',
    service: 'ftp',
    load: () => rpc<FtpConfig>('ftp/config'),
    save: (d) => rpc('ftp/config', d),
  })
  return (
    <Section title={<>ipDISK / <Term k="ftp">FTP</Term></>} description="FTP 프로그램이나 웹 브라우저로 외부에서 파일을 주고받습니다." actions={<ServiceStatusMark status={status} />}>
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) =>
          d.enable && d.anonymous && !o.anonymous ? '익명 접속을 켜면 계정 없이 누구나 FTP 로 디스크에 들어올 수 있습니다.' : null
        }
      >
        {(d, c) => {
          const pasvBad = !(validPort(d.passive_port.min) && validPort(d.passive_port.max) && d.passive_port.min <= d.passive_port.max)
          return (
            <>
              <Field label="사용" inline>
                <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
              </Field>
              <div className={d.enable ? '' : 'vu-dim'} aria-disabled={!d.enable}>
                <Field label={<>FTP <Term k="port">포트</Term></>} hint="기본 21" inline htmlFor="ftp-port" error={validPort(d.port.ftp) ? undefined : '1~65535 사이로 입력하세요.'}>
                  <TextInput id="ftp-port" inputMode="numeric" className="num" value={d.port.ftp ? String(d.port.ftp) : ''} onChange={(e) => c.set('port.ftp', num(e.target.value))} />
                </Field>
                <Field label="HTTP 포트" hint="웹 브라우저로 여는 ipDISK 포트, 기본 9000" inline htmlFor="ftp-http" error={validPort(d.port.http) ? undefined : '1~65535 사이로 입력하세요.'}>
                  <TextInput id="ftp-http" inputMode="numeric" className="num" value={d.port.http ? String(d.port.http) : ''} onChange={(e) => c.set('port.http', num(e.target.value))} />
                </Field>
                <Field label="Passive 포트 범위" hint="기본 62000 ~ 63000" inline error={pasvBad ? '시작이 끝보다 작은 1~65535 범위로 입력하세요.' : undefined}>
                  <div className="vu-pair">
                    <TextInput aria-label="Passive 시작" inputMode="numeric" className="num" value={String(d.passive_port.min || '')} onChange={(e) => c.set('passive_port.min', num(e.target.value))} />
                    <TextInput aria-label="Passive 끝" inputMode="numeric" className="num" value={String(d.passive_port.max || '')} onChange={(e) => c.set('passive_port.max', num(e.target.value))} />
                  </div>
                </Field>
                <Field label="문자셋" hint="파일 이름이 깨지면 바꿔 보세요." inline htmlFor="ftp-cs">
                  <Select
                    id="ftp-cs"
                    value={d.charset}
                    onChange={(e) => c.set('charset', e.target.value)}
                    options={(CHARSETS.includes(d.charset) ? CHARSETS : [d.charset, ...CHARSETS]).map((x) => ({ value: x, label: x === 'AUTO' ? '자동' : x }))}
                  />
                </Field>
                <Field label="익명 접속" hint="계정 없이 들어오게 합니다. 보통은 끄세요." inline>
                  <Switch checked={d.anonymous} onChange={(v) => c.set('anonymous', v)} label={d.anonymous ? '허용' : '막음'} />
                </Field>
              </div>
            </>
          )
        }}
      </ConfigForm>
    </Section>
  )
}

interface PortRow {
  port: number
}

function FtpAlgSection() {
  const list = useRpc<number[]>('ftp/port/list')
  const invalidate = useInvalidate()
  const rows = list.data?.map((port) => ({ port }))
  const columns: Column<PortRow>[] = [{ key: 'p', header: '포트', render: (r) => <span className="num">{r.port}</span>, sort: (r) => r.port }]
  return (
    <Section
      title="FTP 비정규 포트"
      description="집 안의 다른 FTP 서버를 21 이 아닌 포트로 열어 두었을 때, 그 포트를 여기 적어야 공유기가 FTP 연결을 제대로 통과시킵니다."
    >
      <CrudList<PortRow, { port: string }>
        rows={rows}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        columns={columns}
        rowKey={(r) => String(r.port)}
        itemLabel={(r) => `${r.port} 포트`}
        addLabel="포트 추가"
        empty={<Empty title="추가한 포트가 없습니다.">FTP 서버를 21 번 포트로만 쓴다면 비워 두어도 됩니다.</Empty>}
        newDraft={() => ({ port: '' })}
        validate={(d) => {
          const n = parseInt(d.port, 10)
          if (!validPort(n)) return '1~65535 사이 포트를 입력하세요.'
          if (list.data?.includes(n)) return '이미 있는 포트입니다.'
          return null
        }}
        renderForm={(d, set) => (
          <Field label="포트" htmlFor="alg-port">
            <TextInput id="alg-port" inputMode="numeric" className="num" value={d.port} onChange={(e) => set('port', e.target.value.replace(/\D/g, ''))} autoFocus />
          </Field>
        )}
        onCreate={async (d) => {
          await rpc('ftp/port/add', parseInt(d.port, 10))
          await invalidate('ftp/port/list')
        }}
        onDelete={async (rs) => {
          for (const r of rs) await rpc('ftp/port/del', [r.port])
          await invalidate('ftp/port/list')
        }}
      />
    </Section>
  )
}
