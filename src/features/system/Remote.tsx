import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ActionButton, ConfigForm, Page, useConfig, type ConfigHandle } from '../../components/patterns'
import { Button, ErrorNotice, Field, KeyValue, Notice, Section, Segmented, Skeleton, Status, Switch, TextInput } from '../../components/ui'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { describeError, rpc } from '../../api/rpc'
import { toast } from '../../components/toast'
import { FilePick, StrongConfirm, downloadBase64, fileStamp, fileToBase64, inRange, toInt } from './shared'
import './system.css'
import { CONSOLE_HOST } from '../../lib/console'

type HttpMode = 'HTTP' | 'HTTPS' | 'BOTH'

interface HttpConfig {
  mode: HttpMode
  http_port: number
  https_port: number
  remotehttp_flag: boolean
  remotehttp_port: number
  remotehttps_flag: boolean
  remotehttps_port: number
}

type CertMode = 'NONE' | 'SELF' | 'SSL'

interface CertDetail {
  notbefore: string
  notafter: string
  cn: string
  san: string[]
  valid: boolean
}

interface CertInfo {
  mode: CertMode
  self?: CertDetail | null
  ssl?: CertDetail | null
}

interface AclEntry {
  ntag: 'lan' | 'wan1'
  open: { flag: boolean; port: number }
  filter: { flag: boolean; whitelist: { max: number; rules: unknown[] } }
}

interface DirectPort {
  mode: number
  port: number
  suggested: number
}

const modeOptions: { value: HttpMode; label: string }[] = [
  { value: 'HTTP', label: 'HTTP' },
  { value: 'BOTH', label: 'HTTP + HTTPS' },
  { value: 'HTTPS', label: 'HTTPS' },
]

const hasHttp = (m: HttpMode) => m === 'HTTP' || m === 'BOTH'
const hasHttps = (m: HttpMode) => m === 'HTTPS' || m === 'BOTH'

const CONSOLE_PATH = `${CONSOLE_HOST} → 공유기 HTTP 80번 포트`

/** ConfigForm 의 저장 동작을 강한 확인 대화상자로 가로챈다 */
function useGuardedSave<T>(cfg: ConfigHandle<T>, needsGuard: (d: T, o: T) => boolean) {
  const [asking, setAsking] = useState(false)
  const guarded: ConfigHandle<T> = {
    ...cfg,
    save: async () => {
      if (cfg.draft !== undefined && cfg.original !== undefined && needsGuard(cfg.draft, cfg.original)) setAsking(true)
      else await cfg.save()
    },
  }
  return { guarded, asking, close: () => setAsking(false), confirm: () => (setAsking(false), cfg.save()) }
}

function protocolErrors(d: HttpConfig): Record<string, string> {
  const e: Record<string, string> = {}
  if (hasHttp(d.mode) && !inRange(d.http_port, 1, 65535)) e.http = '1~65535 사이의 포트를 입력하세요.'
  if (hasHttps(d.mode) && !inRange(d.https_port, 1, 65535)) e.https = '1~65535 사이의 포트를 입력하세요.'
  if (d.mode === 'BOTH' && d.http_port === d.https_port) e.https = 'HTTP 포트와 다른 번호를 쓰세요.'
  return e
}

function ProtocolForm() {
  const cfg = useConfig<HttpConfig>('http/config', {
    successMessage: '접속 방식을 저장했습니다.',
    toParams: (d) => {
      const first = Object.values(protocolErrors(d))[0]
      if (first) throw new Error(first)
      const p: Record<string, unknown> = { mode: d.mode }
      if (hasHttp(d.mode)) p.http_port = d.http_port
      if (hasHttps(d.mode)) p.https_port = d.https_port
      p.commit = true
      return p
    },
  })
  const breaksConsole = (d: HttpConfig, o: HttpConfig) => !hasHttp(d.mode) || d.http_port !== o.http_port
  const g = useGuardedSave(cfg, breaksConsole)
  return (
    <>
      <ConfigForm
        cfg={g.guarded}
        confirm={(d, o) =>
          breaksConsole(d, o) ? null : (
            <>
              <p>공유기 웹 관리 서버가 새 설정으로 다시 뜨면서 잠깐 응답하지 않을 수 있습니다.</p>
              {d.mode !== o.mode && (
                <p>
                  접속 방식: {o.mode} → {d.mode}
                </p>
              )}
              {d.https_port !== o.https_port && (
                <p>
                  HTTPS 포트: <span className="num">{o.https_port}</span> → <span className="num">{d.https_port}</span>
                </p>
              )}
            </>
          )
        }
      >
        {(d, c) => {
          const errs = protocolErrors(d)
          return (
            <>
              {!hasHttp(d.mode) || d.http_port !== 80 ? (
                <Notice tone="bad" title="이대로 저장하면 이 콘솔 접속이 끊깁니다">
                  이 콘솔은 {CONSOLE_PATH} 경로로 들어옵니다. HTTP 를 끄거나 포트를 바꾸면 밖에서는 다시 들어올 수 없습니다.
                </Notice>
              ) : null}
              <Field label="접속 프로토콜" inline hint="내부 네트워크에서 공유기 관리 화면에 들어올 때 쓰는 방식입니다.">
                <Segmented<HttpMode> label="접속 프로토콜" value={d.mode} onChange={(v) => c.set('mode', v)} options={modeOptions} />
              </Field>
              {hasHttp(d.mode) && (
                <Field label={<>HTTP <Term k="port">포트</Term></>} inline error={errs.http} hint="이 콘솔이 쓰는 포트입니다. 80 에서 바꾸지 마세요.">
                  <TextInput type="number" min={1} max={65535} value={d.http_port} onChange={(e) => c.set('http_port', toInt(e.target.value))} />
                </Field>
              )}
              {hasHttps(d.mode) && (
                <Field label={<><Term k="https">HTTPS</Term> 포트</>} inline error={errs.https}>
                  <TextInput type="number" min={1} max={65535} value={d.https_port} onChange={(e) => c.set('https_port', toInt(e.target.value))} />
                </Field>
              )}
            </>
          )
        }}
      </ConfigForm>
      <StrongConfirm
        open={g.asking}
        onClose={g.close}
        onConfirm={g.confirm}
        title="이 콘솔 접속이 끊기는 변경입니다"
        actionLabel="그래도 적용"
        ack="접속이 끊기면 집 안에서 공유기(192.168.0.1)에 직접 들어가 되돌려야 한다는 것을 압니다."
      >
        <p>
          이 콘솔은 <strong>{CONSOLE_PATH}</strong> 로 연결됩니다.
        </p>
        <p>
          HTTP 를 끄거나 HTTP 포트를 바꾸면 저장하는 순간 이 화면이 응답을 잃고, {CONSOLE_HOST}의 프록시 설정을 함께 바꾸기 전까지 밖에서는 다시
          들어올 수 없습니다.
        </p>
      </StrongConfirm>
    </>
  )
}

function remoteErrors(d: HttpConfig): Record<string, string> {
  const e: Record<string, string> = {}
  if (d.remotehttp_flag && !inRange(d.remotehttp_port, 1, 65535)) e.http = '1~65535 사이의 포트를 입력하세요.'
  if (d.remotehttps_flag && !inRange(d.remotehttps_port, 1, 65535)) e.https = '1~65535 사이의 포트를 입력하세요.'
  if (d.remotehttp_flag && d.remotehttps_flag && d.remotehttp_port === d.remotehttps_port) e.https = 'HTTP 원격 관리 포트와 다른 번호를 쓰세요.'
  return e
}

function RemoteForm({ accountChanged }: { accountChanged: boolean | undefined }) {
  const cfg = useConfig<HttpConfig>('http/config', {
    invalidate: ['acl/config', 'system/info'],
    successMessage: '원격 관리 포트를 저장했습니다.',
    toParams: (d, o) => {
      const first = Object.values(remoteErrors(d))[0]
      if (first) throw new Error(first)
      const p: Record<string, unknown> = {}
      if (d.remotehttp_flag !== o.remotehttp_flag || d.remotehttp_port !== o.remotehttp_port) {
        p.remotehttp_flag = d.remotehttp_flag
        p.remotehttp_port = d.remotehttp_port
      }
      if (d.remotehttps_flag !== o.remotehttps_flag || d.remotehttps_port !== o.remotehttps_port) {
        p.remotehttps_flag = d.remotehttps_flag
        p.remotehttps_port = d.remotehttps_port
      }
      p.commit = true
      return p
    },
  })
  if (accountChanged === false)
    return (
      <Notice tone="warn" title="관리자 계정을 먼저 바꿔야 합니다">
        기본 관리자 계정 그대로는 외부에서 관리 화면을 열 수 없습니다. <Link to="/system/admin">관리자 계정</Link> 화면에서 먼저 바꾸세요.
      </Notice>
    )
  return (
    <ConfigForm
      cfg={cfg}
      confirm={(d, o) => {
        const opening = (d.remotehttp_flag && !o.remotehttp_flag) || (d.remotehttps_flag && !o.remotehttps_flag)
        return (
          <>
            {opening ? (
              <p>
                <strong>인터넷 어디에서나 공유기 로그인 화면이 열립니다.</strong> 관리자 비밀번호가 약하면 위험합니다. 보안 메뉴의 관리 접근 제한에서
                외부 접속 허용 주소를 함께 정해 두세요.
              </p>
            ) : (
              <p>외부에서 이 포트로 공유기 관리 화면에 들어오던 접속이 바뀝니다.</p>
            )}
            <p>이 콘솔은 내부 네트워크 경로({CONSOLE_HOST})로 들어오므로 원격 관리 포트를 바꿔도 끊기지 않습니다.</p>
          </>
        )
      }}
    >
      {(d, c) => {
        const errs = remoteErrors(d)
        return (
          <>
            <Field label="HTTP 원격 관리" inline error={errs.http} hint="외부(인터넷)에서 이 포트로 관리 화면에 들어옵니다.">
              <div className="sys-row">
                <Switch checked={d.remotehttp_flag} onChange={(v) => c.set('remotehttp_flag', v)} label={d.remotehttp_flag ? '사용' : '사용 안 함'} />
                {d.remotehttp_flag && (
                  <TextInput
                    type="number"
                    min={1}
                    max={65535}
                    value={d.remotehttp_port}
                    onChange={(e) => c.set('remotehttp_port', toInt(e.target.value))}
                    aria-label="HTTP 원격 관리 포트"
                  />
                )}
              </div>
            </Field>
            {hasHttps(d.mode) && (
              <Field label="HTTPS 원격 관리" inline error={errs.https}>
                <div className="sys-row">
                  <Switch checked={d.remotehttps_flag} onChange={(v) => c.set('remotehttps_flag', v)} label={d.remotehttps_flag ? '사용' : '사용 안 함'} />
                  {d.remotehttps_flag && (
                    <TextInput
                      type="number"
                      min={1}
                      max={65535}
                      value={d.remotehttps_port}
                      onChange={(e) => c.set('remotehttps_port', toInt(e.target.value))}
                      aria-label="HTTPS 원격 관리 포트"
                    />
                  )}
                </div>
              </Field>
            )}
          </>
        )
      }}
    </ConfigForm>
  )
}

function AclSummary() {
  const acl = useRpc<AclEntry[]>('acl/config')
  if (acl.isLoading) return <Skeleton rows={2} />
  if (acl.isError) return <ErrorNotice error={acl.error} onRetry={() => acl.refetch()} />
  const row = (tag: 'lan' | 'wan1') => acl.data?.find((a) => a.ntag === tag)
  const label = (a: AclEntry | undefined) =>
    !a ? (
      '—'
    ) : a.filter.flag ? (
      <Status tone="ok">
        허용 주소만 접속 ({a.filter.whitelist.rules.length}/{a.filter.whitelist.max})
      </Status>
    ) : (
      <Status tone="idle">제한 없음</Status>
    )
  return (
    <>
      <KeyValue
        items={[
          { k: '외부 접속 제한', v: label(row('wan1')) },
          { k: '내부 접속 제한', v: label(row('lan')) },
        ]}
      />
      <p className="field-hint">
        접속을 허용할 IP 주소 목록은 <Link to="/security/access">관리 접근 제한</Link> 화면에서 정합니다. 내부 접속 제한을 켤 때는 {CONSOLE_HOST}를
        반드시 허용 목록에 넣어야 이 콘솔이 끊기지 않습니다.
      </p>
    </>
  )
}

const certModeLabel: Record<CertMode, string> = { NONE: '사용 안 함', SELF: '자체 서명 인증서', SSL: '업로드한 SSL 인증서' }

function CertDetailView({ c }: { c: CertDetail }) {
  return (
    <KeyValue
      items={[
        { k: '상태', v: c.valid ? <Status tone="ok">유효</Status> : <Status tone="warn">갱신 필요</Status> },
        { k: '주체(CN)', v: <span className="mono">{c.cn}</span> },
        { k: '대체 이름', v: <span className="mono">{c.san?.join(', ') || '—'}</span> },
        { k: '유효 기간 시작', v: <span className="num">{c.notbefore}</span> },
        { k: '유효 기간 끝', v: <span className="num">{c.notafter}</span> },
      ]}
    />
  )
}

function CertSection({ httpsOn }: { httpsOn: boolean }) {
  const info = useRpc<CertInfo>('https/cert/info')
  const [busy, setBusy] = useState<string | null>(null)
  const [crt, setCrt] = useState<File | null>(null)
  const [key, setKey] = useState<File | null>(null)

  const run = async (label: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(label)
    try {
      await fn()
      toast(done)
      await info.refetch()
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(null)
    }
  }

  const generate = (renew: boolean) =>
    run(
      'gen',
      async () => {
        await rpc('https/cert/gen')
        await rpc('http/config', { commit: true })
      },
      renew ? '자체 서명 인증서를 갱신했습니다.' : '자체 서명 인증서를 만들었습니다.',
    )

  const download = () =>
    run(
      'get',
      async () => {
        const r = await rpc<{ mode: string; crt: string }>('https/cert/get', { mode: 'SELF' })
        downloadBase64(`cert_${fileStamp()}.crt`, r.crt, 'application/x-x509-ca-cert')
      },
      '인증서를 다운로드했습니다.',
    )

  const upload = () =>
    run(
      'set',
      async () => {
        if (!crt || !key) throw new Error('인증서 파일(.crt)과 인증키 파일(.key)을 모두 고르세요.')
        const r = await rpc<{ status?: string } | null>('https/cert/set', {
          mode: 'SSL',
          crt: await fileToBase64(crt),
          key: await fileToBase64(key),
        })
        const status = r?.status
        if (status !== 'OK' && status !== 'WARNING') throw new Error('파일이 올바르지 않아 인증서를 등록하지 못했습니다. 짝이 맞는 .crt 와 .key 를 고르세요.')
        if (status === 'WARNING') toast('기간 만료나 표준 미준수로 브라우저 경고가 뜰 수 있습니다.', 'bad')
        setCrt(null)
        setKey(null)
      },
      'SSL 인증서를 올렸습니다.',
    )

  const applyMode = (mode: CertMode) => run('mode', () => rpc('https/cert/config', { mode }), `${certModeLabel[mode]}를 쓰도록 바꿨습니다.`)

  if (info.isLoading) return <Skeleton rows={5} />
  if (info.isError) return <ErrorNotice error={info.error} onRetry={() => info.refetch()} />
  const d = info.data!
  return (
    <>
      {!httpsOn && (
        <Notice tone="info" title="지금은 HTTPS 를 쓰지 않습니다">
          인증서는 위의 접속 프로토콜에 HTTPS 를 포함했을 때만 쓰입니다. 이 콘솔은 HTTP 로 연결되므로 인증서와 무관합니다.
        </Notice>
      )}
      <KeyValue items={[{ k: '사용 중인 인증서', v: certModeLabel[d.mode] ?? d.mode }]} />

      <div className="sys-sub-block">
        <p className="sys-sub-title">자체 서명 인증서</p>
        {d.self ? <CertDetailView c={d.self} /> : <p className="field-hint">만든 인증서가 없습니다.</p>}
        <p className="field-hint">내부 IP 주소나 DDNS 주소를 바꿨다면 인증서를 갱신해야 합니다. 브라우저 경고를 없애려면 다운로드해 기기의 신뢰할 수 있는 루트 인증서로 등록하세요.</p>
        <div className="sys-actions">
          <Button busy={busy === 'gen'} onClick={() => generate(!!d.self)}>
            {d.self ? '인증서 갱신' : '인증서 만들기'}
          </Button>
          {d.self && (
            <Button busy={busy === 'get'} onClick={download}>
              인증서 다운로드
            </Button>
          )}
          {httpsOn && d.self && d.mode !== 'SELF' && (
            <Button tone="primary" busy={busy === 'mode'} onClick={() => applyMode('SELF')}>
              이 인증서 사용
            </Button>
          )}
        </div>
      </div>

      <div className="sys-sub-block">
        <p className="sys-sub-title">SSL 인증서 (인증 기관 발급)</p>
        {d.ssl ? <CertDetailView c={d.ssl} /> : <p className="field-hint">업로드한 인증서가 없습니다.</p>}
        <Field label="인증서 파일" inline>
          <FilePick accept=".crt,.pem,.cer" file={crt} onPick={setCrt} label="인증서(.crt) 고르기" />
        </Field>
        <Field label="인증키 파일" inline>
          <FilePick accept=".key,.pem" file={key} onPick={setKey} label="인증키(.key) 고르기" />
        </Field>
        <div className="sys-actions">
          <Button tone="primary" busy={busy === 'set'} disabled={!crt || !key} onClick={upload}>
            인증서 올리기
          </Button>
          {httpsOn && d.ssl && d.mode !== 'SSL' && (
            <Button busy={busy === 'mode'} onClick={() => applyMode('SSL')}>
              이 인증서 사용
            </Button>
          )}
          {d.ssl && (
            <ActionButton
              label="저장된 인증서 삭제"
              tone="danger"
              method="https/cert/del"
              confirmTitle="저장된 인증서를 삭제할까요?"
              confirmBody={<p>HTTPS 로 접속하던 기기는 인증서를 다시 올리거나 자체 서명 인증서로 바꾸기 전까지 경고를 보게 됩니다.</p>}
              done="인증서를 삭제했습니다."
              onDone={() => info.refetch()}
            />
          )}
        </div>
      </div>
    </>
  )
}

function DirectPortForm() {
  const cfg = useConfig<DirectPort>('httpd/direct/portcfg', {
    successMessage: '직접 접속 포트를 저장했습니다. 다음 접속부터 적용됩니다(최대 약 1분).',
    toParams: (d) => {
      if (d.mode !== 1) return { mode: 0 }
      if (!inRange(d.port, 10000, 32767)) throw new Error('10000~32767 사이의 포트를 입력하세요.')
      return { mode: 1, port: d.port }
    },
  })
  return (
    <ConfigForm cfg={cfg}>
      {(d, c) => (
        <>
          <Field label="포트 지정" inline hint={`지정하지 않으면 공유기가 정한 포트(${d.suggested || '—'})를 씁니다.`}>
            <Switch
              checked={d.mode === 1}
              onChange={(v) => {
                c.set('mode', v ? 1 : 0)
                if (v && !d.port) c.set('port', d.suggested)
              }}
              label={d.mode === 1 ? '직접 지정' : '자동'}
            />
          </Field>
          {d.mode === 1 && (
            <Field
              label="포트"
              inline
              error={inRange(d.port, 10000, 32767) ? undefined : '10000~32767 사이의 포트를 입력하세요.'}
              hint="상위 공유기가 있으면 이 포트를 이 공유기의 WAN IP 로 포트포워딩하세요."
            >
              <TextInput type="number" min={10000} max={32767} value={d.port} onChange={(e) => c.set('port', toInt(e.target.value))} />
            </Field>
          )}
        </>
      )}
    </ConfigForm>
  )
}

export default function Remote() {
  const http = useRpc<HttpConfig>('http/config')
  const changed = useRpc<boolean>('admin/changed')
  const httpsOn = http.data ? hasHttps(http.data.mode) : false
  return (
    <Page title="원격 관리" description="공유기 관리 화면에 들어오는 방식과 포트, 외부 접속, HTTPS 인증서를 다룹니다.">
      <Notice tone="warn" title="이 콘솔이 쓰는 경로를 먼저 확인하세요">
        이 콘솔은 {CONSOLE_PATH} 로 들어옵니다. 아래 접속 프로토콜과 HTTP 포트를 바꾸면 이 화면 접속이 끊깁니다.
      </Notice>
      <Section title="접속 프로토콜" description="내부 네트워크에서 관리 화면에 들어올 때 쓰는 프로토콜과 포트입니다.">
        <ProtocolForm />
      </Section>
      <Section title={<Term k="remoteMgmt">원격 관리 포트</Term>} description="집 밖(인터넷)에서 공유기 관리 화면에 직접 들어오는 포트입니다.">
        <RemoteForm accountChanged={changed.data} />
      </Section>
      <Section title={<Term k="acl">접속 허용 주소</Term>} description="관리 화면에 들어올 수 있는 주소를 제한하는 설정의 현재 상태입니다.">
        <AclSummary />
      </Section>
      <Section title={<><Term k="https">HTTPS</Term> 인증서</>} description="HTTPS 로 접속할 때 브라우저에 보여 줄 인증서입니다.">
        <CertSection httpsOn={httpsOn} />
      </Section>
      <Section title="ipTIME ID 직접 접속 포트" description="ipTIME ID 로 공유기 웹 서버에 바로 붙을 때 쓰는 포트입니다.">
        <DirectPortForm />
      </Section>
    </Page>
  )
}
