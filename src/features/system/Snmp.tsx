import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { ErrorNotice, Field, KeyValue, Notice, Section, Segmented, Select, Skeleton, Status, Switch, TextInput, type StatusTone } from '../../components/ui'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { isValidIPv4 } from '../../lib/format'
import { PasswordInput, inRange, toInt } from './shared'
import './system.css'

interface SnmpV2c {
  permission: 'ro' | 'rw'
  enable: boolean
  community: string
}

interface SnmpV3 {
  permission: 'ro' | 'rw'
  enable: boolean
  user: string
  security_level: number
  auth_type: number
  auth_pass: string
  priv_type: number
  priv_pass: string
}

interface SnmpConfig {
  enable: boolean
  version: number
  port: number
  info: { sysname: string; location: string; contact: string; desc: string }
  v2c: SnmpV2c[]
  v3: SnmpV3[]
}

interface SnmpTrap {
  enable: boolean
  hostip: string
  port: number
}

interface CwmpConfig {
  active: boolean
  acs: { inform: boolean; interval: number; time: string; url: string; user: string; pass: string }
  cpe: { interface: string; port: number; user: string; pass: string }
  diag?: unknown
}

const permLabel = { ro: '읽기 전용', rw: '읽기·쓰기' } as const

const securityOptions = [
  { value: 0, label: '인증·암호화 없음' },
  { value: 1, label: '인증만' },
  { value: 2, label: '인증과 암호화' },
]
const authOptions = ['MD5', 'SHA', 'SHA224', 'SHA256', 'SHA384', 'SHA512'].map((l, i) => ({ value: i, label: l }))
const privOptions = ['DES', 'AES', 'AES192', 'AES256'].map((l, i) => ({ value: i, label: l }))

function snmpErrors(d: SnmpConfig): Record<string, string> {
  const e: Record<string, string> = {}
  if (!d.enable) return e
  if (!inRange(d.port, 1, 65535)) e.port = '1~65535 사이의 포트를 입력하세요.'
  if (d.version === 2) {
    if (!d.v2c.some((c) => c.enable)) e.v2c = '커뮤니티를 하나 이상 켜세요.'
    d.v2c.forEach((c, i) => {
      if (c.enable && !c.community.trim()) e[`v2c${i}`] = '커뮤니티 이름을 입력하세요.'
    })
  } else {
    if (!d.v3.some((u) => u.enable)) e.v3 = '사용자를 하나 이상 켜세요.'
    d.v3.forEach((u, i) => {
      if (!u.enable) return
      if (!u.user.trim()) e[`v3u${i}`] = '사용자 이름을 입력하세요.'
      if (u.security_level >= 1 && u.auth_pass.length < 8) e[`v3a${i}`] = '인증 비밀번호는 8글자 이상이어야 합니다.'
      if (u.security_level >= 2 && u.priv_pass.length < 8) e[`v3p${i}`] = '암호화 비밀번호는 8글자 이상이어야 합니다.'
    })
  }
  return e
}

function SnmpForm() {
  const cfg = useConfig<SnmpConfig>('snmp/get', {
    writeMethod: 'snmp/set',
    successMessage: 'SNMP 설정을 저장했습니다.',
    toParams: (d) => {
      if (!d.enable) return { enable: false }
      const first = Object.values(snmpErrors(d))[0]
      if (first) throw new Error(first)
      return { enable: true, version: d.version, port: d.port, info: d.info, v2c: d.v2c, v3: d.v3 }
    },
  })
  return (
    <ConfigForm cfg={cfg}>
      {(d, c) => {
        const errs = snmpErrors(d)
        return (
          <>
            <Field label="SNMP" inline hint="네트워크 관리 프로그램이 공유기 상태를 읽어 갈 수 있게 합니다. 쓰지 않으면 꺼 두세요.">
              <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '사용' : '사용 안 함'} />
            </Field>
            {d.enable && (
              <>
                <Field label="버전" inline>
                  <Segmented<number>
                    label="SNMP 버전"
                    value={d.version}
                    onChange={(v) => c.set('version', v)}
                    options={[
                      { value: 2, label: 'v2c' },
                      { value: 3, label: 'v3' },
                    ]}
                  />
                </Field>
                <Field label={<Term k="port">포트</Term>} inline error={errs.port}>
                  <TextInput type="number" min={1} max={65535} value={d.port} onChange={(e) => c.set('port', toInt(e.target.value))} />
                </Field>
                <Field label="시스템 이름" inline>
                  <TextInput value={d.info.sysname} onChange={(e) => c.set('info.sysname', e.target.value)} />
                </Field>
                <Field label="위치" inline>
                  <TextInput value={d.info.location} onChange={(e) => c.set('info.location', e.target.value)} />
                </Field>
                <Field label="연락처" inline>
                  <TextInput value={d.info.contact} onChange={(e) => c.set('info.contact', e.target.value)} />
                </Field>
                <Field label="설명" inline>
                  <TextInput value={d.info.desc} onChange={(e) => c.set('info.desc', e.target.value)} />
                </Field>
                {d.version === 2 ? (
                  <>
                    {errs.v2c && <Notice tone="warn" title={errs.v2c} />}
                    {d.v2c.map((cm, i) => (
                      <div key={i} className="sys-sub-block">
                        <p className="sys-sub-title">
                          커뮤니티 {i + 1} · {permLabel[cm.permission]}
                        </p>
                        <Field label="사용" inline>
                          <Switch checked={cm.enable} onChange={(v) => c.set(['v2c', i, 'enable'], v)} label={cm.enable ? '사용' : '사용 안 함'} />
                        </Field>
                        {cm.enable && (
                          <Field label="커뮤니티 이름" inline error={errs[`v2c${i}`]} hint="관리 프로그램에 같은 이름을 넣어야 합니다. public 같은 흔한 이름은 피하세요.">
                            <PasswordInput value={cm.community} onChange={(e) => c.set(['v2c', i, 'community'], e.target.value)} autoComplete="off" />
                          </Field>
                        )}
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    {errs.v3 && <Notice tone="warn" title={errs.v3} />}
                    {d.v3.map((u, i) => (
                      <div key={i} className="sys-sub-block">
                        <p className="sys-sub-title">
                          사용자 {i + 1} · {permLabel[u.permission]}
                        </p>
                        <Field label="사용" inline>
                          <Switch checked={u.enable} onChange={(v) => c.set(['v3', i, 'enable'], v)} label={u.enable ? '사용' : '사용 안 함'} />
                        </Field>
                        {u.enable && (
                          <>
                            <Field label="사용자 이름" inline error={errs[`v3u${i}`]}>
                              <TextInput value={u.user} onChange={(e) => c.set(['v3', i, 'user'], e.target.value)} autoComplete="off" />
                            </Field>
                            <Field label="보안 수준" inline>
                              <Select value={u.security_level} onChange={(e) => c.set(['v3', i, 'security_level'], Number(e.target.value))} options={securityOptions} />
                            </Field>
                            {u.security_level >= 1 && (
                              <>
                                <Field label="인증 알고리즘" inline>
                                  <Select value={u.auth_type} onChange={(e) => c.set(['v3', i, 'auth_type'], Number(e.target.value))} options={authOptions} />
                                </Field>
                                <Field label="인증 비밀번호" inline error={errs[`v3a${i}`]} hint="8글자 이상">
                                  <PasswordInput value={u.auth_pass} onChange={(e) => c.set(['v3', i, 'auth_pass'], e.target.value)} autoComplete="new-password" />
                                </Field>
                              </>
                            )}
                            {u.security_level >= 2 && (
                              <>
                                <Field label="암호화 알고리즘" inline>
                                  <Select value={u.priv_type} onChange={(e) => c.set(['v3', i, 'priv_type'], Number(e.target.value))} options={privOptions} />
                                </Field>
                                <Field label="암호화 비밀번호" inline error={errs[`v3p${i}`]} hint="8글자 이상">
                                  <PasswordInput value={u.priv_pass} onChange={(e) => c.set(['v3', i, 'priv_pass'], e.target.value)} autoComplete="new-password" />
                                </Field>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </>
        )
      }}
    </ConfigForm>
  )
}

function TrapForm() {
  const cfg = useConfig<SnmpTrap>('snmp/trap/get', {
    writeMethod: 'snmp/trap/set',
    successMessage: 'SNMP Trap 설정을 저장했습니다.',
    toParams: (d) => {
      if (d.enable) {
        if (!d.hostip.trim()) throw new Error('Trap 을 받을 호스트 주소를 입력하세요.')
        if (!inRange(d.port, 1, 65535)) throw new Error('1~65535 사이의 포트를 입력하세요.')
      }
      return { enable: d.enable, hostip: d.hostip.trim(), port: d.port }
    },
  })
  return (
    <ConfigForm cfg={cfg}>
      {(d, c) => (
        <>
          <Field label="Trap 보내기" inline hint="Trap 은 SNMP 의 읽기 전용 커뮤니티(사용자) 설정을 씁니다.">
            <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '사용' : '사용 안 함'} />
          </Field>
          {d.enable && (
            <>
              <Field
                label="받는 호스트"
                inline
                error={d.hostip && !isValidIPv4(d.hostip) && !/^[A-Za-z0-9.-]+$/.test(d.hostip) ? 'IP 주소나 호스트 이름을 입력하세요.' : undefined}
              >
                <TextInput value={d.hostip} onChange={(e) => c.set('hostip', e.target.value)} spellCheck={false} placeholder="192.168.0.10" />
              </Field>
              <Field label="포트" inline error={inRange(d.port, 1, 65535) ? undefined : '1~65535 사이의 포트를 입력하세요.'}>
                <TextInput type="number" min={1} max={65535} value={d.port} onChange={(e) => c.set('port', toInt(e.target.value))} />
              </Field>
            </>
          )}
        </>
      )}
    </ConfigForm>
  )
}

const cwmpStatus: Record<string, { tone: StatusTone; label: string }> = {
  connected: { tone: 'ok', label: '연결됨' },
  connecting: { tone: 'warn', label: '연결 중' },
  connect_error: { tone: 'bad', label: '연결 실패' },
  unknown: { tone: 'idle', label: '설정 안 됨' },
}

function CwmpForm() {
  const status = useRpc<string>('cwmp/status', undefined, { refetchInterval: 15_000 })
  const cfg = useConfig<CwmpConfig>('cwmp/get', {
    writeMethod: 'cwmp/set',
    invalidate: ['cwmp/status'],
    successMessage: 'TR-069 설정을 저장했습니다.',
    toParams: (d) => {
      if (!d.active) return { active: false }
      if (!/^https?:\/\/\S+$/.test(d.acs.url.trim())) throw new Error('ACS 주소를 http:// 또는 https:// 로 시작하게 입력하세요.')
      if (d.acs.inform && !(d.acs.interval > 0)) throw new Error('알림 간격을 1초 이상으로 입력하세요.')
      if (!inRange(d.cpe.port, 1, 65535)) throw new Error('연결 요청 포트를 1~65535 사이로 입력하세요.')
      return { active: true, acs: { ...d.acs, url: d.acs.url.trim() }, cpe: d.cpe }
    },
  })
  const st = cwmpStatus[status.data ?? ''] ?? { tone: 'idle' as StatusTone, label: status.data ?? '—' }
  return (
    <>
      <KeyValue items={[{ k: 'ACS 연결 상태', v: <Status tone={st.tone}>{st.label}</Status> }]} />
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) => (d.active && !o.active ? <p>켜면 지정한 ACS 서버가 이 공유기의 설정을 원격으로 읽고 바꿀 수 있습니다. 통신사나 관리 업체가 요청한 경우에만 켜세요.</p> : null)}
      >
        {(d, c) => (
          <>
            <Field label="TR-069(CWMP)" inline hint="통신사·관리 업체의 원격 관리 서버(ACS)에 공유기를 등록합니다. 집에서는 보통 쓰지 않습니다.">
              <Switch checked={d.active} onChange={(v) => c.set('active', v)} label={d.active ? '사용' : '사용 안 함'} />
            </Field>
            {d.active && (
              <>
                <div className="sys-sub-block">
                  <p className="sys-sub-title">ACS 서버</p>
                  <Field label="ACS 주소" inline>
                    <TextInput value={d.acs.url} onChange={(e) => c.set('acs.url', e.target.value)} spellCheck={false} placeholder="https://acs.example.com/" />
                  </Field>
                  <Field label="ACS 사용자 이름" inline>
                    <TextInput value={d.acs.user} onChange={(e) => c.set('acs.user', e.target.value)} autoComplete="off" />
                  </Field>
                  <Field label="ACS 비밀번호" inline>
                    <PasswordInput value={d.acs.pass} onChange={(e) => c.set('acs.pass', e.target.value)} autoComplete="new-password" />
                  </Field>
                  <Field label="주기적 알림" inline hint="정한 간격마다 공유기 상태를 ACS 에 보냅니다.">
                    <div className="sys-row">
                      <Switch checked={d.acs.inform} onChange={(v) => c.set('acs.inform', v)} label={d.acs.inform ? '사용' : '사용 안 함'} />
                      {d.acs.inform && (
                        <TextInput
                          type="number"
                          min={1}
                          value={d.acs.interval}
                          onChange={(e) => c.set('acs.interval', toInt(e.target.value))}
                          suffix="초"
                          aria-label="알림 간격"
                        />
                      )}
                    </div>
                  </Field>
                </div>
                <div className="sys-sub-block">
                  <p className="sys-sub-title">연결 요청(ACS → 공유기)</p>
                  <Field label="인터페이스" inline>
                    <span className="mono">{d.cpe.interface || '—'}</span>
                  </Field>
                  <Field label="포트" inline>
                    <TextInput type="number" min={1} max={65535} value={d.cpe.port} onChange={(e) => c.set('cpe.port', toInt(e.target.value))} />
                  </Field>
                  <Field label="사용자 이름" inline>
                    <TextInput value={d.cpe.user} onChange={(e) => c.set('cpe.user', e.target.value)} autoComplete="off" />
                  </Field>
                  <Field label="비밀번호" inline>
                    <PasswordInput value={d.cpe.pass} onChange={(e) => c.set('cpe.pass', e.target.value)} autoComplete="new-password" />
                  </Field>
                </div>
              </>
            )}
          </>
        )}
      </ConfigForm>
    </>
  )
}

interface IccConfig {
  run: boolean
  hours: number
  status: string
}

function Assistance() {
  const icc = useRpc<IccConfig>('assistance/icc/config')
  const info = useRpc<{ expires: number }>('assistance/icc/info')
  const legacy = useRpc<boolean>('assistance/config')
  if (icc.isLoading) return <Skeleton rows={2} />
  if (icc.isError) return <ErrorNotice error={icc.error} onRetry={() => icc.refetch()} />
  const on = !!icc.data?.run || legacy.data === true
  const expires = info.data?.expires
  return (
    <>
      <KeyValue
        items={[
          { k: '원격 지원', v: on ? <Status tone="warn">켜져 있음</Status> : <Status tone="idle">꺼짐</Status> },
          ...(on && expires && expires > 0
            ? [{ k: '끝나는 시각', v: <span className="num">{new Date(expires * 1000).toLocaleString('ko-KR', { hour12: false })}</span> }]
            : []),
        ]}
      />
      <p className="field-hint">
        ipTIME 고객지원실과 통화한 뒤 상담원이 요청할 때만 켜는 기능입니다. 켜 두는 동안 고객지원실이 이 공유기에 원격으로 접근할 수 있습니다. 켜고 끄는 것은
        기본 관리 화면(시스템 관리 &gt; 기타 설정 &gt; 원격 지원)에서 하세요.
      </p>
    </>
  )
}

export default function Snmp() {
  return (
    <Page title="SNMP · TR-069" description="외부 관리 프로그램과 원격 관리 서버가 공유기에 접근하는 방식을 정합니다. 집에서는 대부분 꺼 둡니다.">
      <Section title={<Term k="snmp">SNMP</Term>}>
        <SnmpForm />
      </Section>
      <Section title="SNMP Trap" description="공유기에 일이 생기면 관리 프로그램에 바로 알립니다.">
        <TrapForm />
      </Section>
      <Section title={<Term k="cwmp">TR-069(CWMP)</Term>}>
        <CwmpForm />
      </Section>
      <Section title="원격 지원" description="ipTIME 고객지원실의 원격 접속 상태입니다.">
        <Assistance />
      </Section>
    </Page>
  )
}
