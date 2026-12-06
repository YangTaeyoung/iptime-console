import { useMemo, useState } from 'react'
import { Page, DataTable } from '../../components/patterns'
import { Button, Dialog, Field, Notice, Section, Segmented, Skeleton, Status, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { Term } from '../../components/Term'
import { toast } from '../../components/toast'
import { formatDateTime } from '../../lib/format'
import { AdminError, useIssueToken, useMcpStatus, useMcpTokens, useRevokeToken, type McpToken } from './api'
import { clientGroups, clients, inkIcons, type Client, type SnippetCtx } from './clients'
import './mcp.css'

const TOOLS: { name: string; body: string; write?: boolean }[] = [
  { name: 'router_status', body: '인터넷 연결·외부 IP·가동 시간·기기 수·메시 상태 요약' },
  { name: 'list_devices', body: '접속 기기 목록 (이름·IP·MAC·대역·신호 세기)' },
  { name: 'get_traffic', body: '지금 오가는 트래픽을 몇 초 재서 계산' },
  { name: 'usage_stats', body: '날짜별·기기별 데이터 사용량 (서버가 1분마다 기록)' },
  { name: 'get_mesh', body: '메시 공유기 연결 구조 (비밀번호는 빼고)' },
  { name: 'recent_events', body: '최근 시스템 로그' },
  { name: 'list_port_forwards', body: '포트포워드 규칙' },
  { name: 'list_dhcp', body: 'DHCP 임대·고정 할당 목록' },
  { name: 'list_wol_targets', body: 'WOL 등록 기기' },
  { name: 'wake_device', body: 'WOL 로 컴퓨터 켜기', write: true },
]

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(`${what} 복사했습니다.`)
  } catch {
    toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'bad')
  }
}

function serverError(e: unknown): string {
  if (e instanceof AdminError) {
    if (e.status === 401) return '공유기 관리자 세션을 확인하지 못했습니다. 다시 로그인한 뒤 새로고침하세요.'
    if (e.status >= 500) return 'MCP 서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요.'
    return e.message
  }
  return 'MCP 서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요.'
}

function BrandMark({ client, size = 28 }: { client: Client; size?: number }) {
  if (inkIcons.has(client.icon))
    return (
      <span
        aria-hidden
        className="mcp-logo brand-mask"
        style={{ width: size, height: size, maskImage: `url("${client.icon}")`, WebkitMaskImage: `url("${client.icon}")` }}
      />
    )
  return <img className="mcp-logo" src={client.icon} alt="" width={size} height={size} />
}

function CodeBlock({ code, caption, lang }: { code: string; caption?: string; lang: string }) {
  return (
    <figure className="code">
      <figcaption>
        <span className="code-caption">{caption ?? lang}</span>
        <button type="button" className="code-copy" onClick={() => copy(code, caption ? `${caption} 내용을` : '내용을')}>
          <Icon name="copy" /> 복사
        </button>
      </figcaption>
      <pre>
        <code>{code}</code>
      </pre>
    </figure>
  )
}

export default function Connect() {
  const status = useMcpStatus()
  const tokens = useMcpTokens()
  const issue = useIssueToken()
  const revoke = useRevokeToken()
  const [clientId, setClientId] = useState(clients[0].id)
  const client = clients.find((c) => c.id === clientId) ?? clients[0]
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'read' | 'write'>('read')
  const [fresh, setFresh] = useState<{ clientId: string; token: string } | null>(null)
  const [reveal, setReveal] = useState(false)
  const [toRevoke, setToRevoke] = useState<McpToken | null>(null)

  const origin = window.location.origin
  const endpoint = status.data?.endpoint ?? `${origin}/mcp`
  const token = fresh?.clientId === client.id ? fresh.token : null
  const ctx: SnippetCtx = useMemo(
    () => ({
      url: endpoint,
      pathUrl: `${endpoint}/t/${token ?? '<토큰>'}`,
      token: token ?? '<토큰>',
      name: 'iptime',
      ready: Boolean(token),
    }),
    [endpoint, token],
  )

  const pick = (id: string) => {
    setClientId(id)
    setName('')
    setReveal(false)
  }

  const submit = async () => {
    try {
      const r = await issue.mutateAsync({ name: name.trim() || client.name, client: client.id, scope })
      setFresh({ clientId: client.id, token: r.token })
      setReveal(false)
      toast('토큰을 발급했습니다. 아래 설정에 들어갔습니다.')
    } catch (e) {
      toast(serverError(e), 'bad')
    }
  }

  const unreachable = status.isError || tokens.isError

  return (
    <Page
      title="AI 에이전트 연결"
      description={
        <>
          <Term k="mcp" /> 를 지원하는 AI 에이전트가 이 공유기의 상태를 읽고, 허락한 작업을 하게 합니다. 에이전트마다{' '}
          <Term k="token">접속 토큰</Term>을 따로 발급하고, 필요 없으면 바로 폐기하세요.
        </>
      }
    >
      <div className="mcp-strip">
        <div>
          <span className="mcp-strip-k">접속 주소</span>
          <span className="mcp-strip-v num">{endpoint}</span>
          <button type="button" className="code-copy" onClick={() => copy(endpoint, '접속 주소를')}>
            <Icon name="copy" /> 복사
          </button>
        </div>
        <div>
          <span className="mcp-strip-k">서버</span>
          {status.isLoading ? (
            <Status tone="idle">확인 중</Status>
          ) : unreachable ? (
            <Status tone="bad">연결 안 됨</Status>
          ) : status.data?.routerLogin === 'ok' ? (
            <Status tone="ok">공유기와 연결됨</Status>
          ) : (
            <Status tone="warn">공유기 로그인 필요</Status>
          )}
        </div>
        <div>
          <span className="mcp-strip-k">발급된 토큰</span>
          <span className="mcp-strip-v num">{tokens.data?.length ?? '—'}</span>
        </div>
      </div>

      {unreachable && <Notice tone="bad" title="MCP 서버 상태를 불러오지 못했습니다">{serverError(status.error ?? tokens.error)}</Notice>}
      {status.data && status.data.routerLogin !== 'ok' && (
        <Notice tone="warn" title="MCP 서버가 공유기에 로그인하지 못했습니다">
          {status.data.routerConfigured
            ? `공유기 응답: ${status.data.routerLogin}`
            : '서버의 mcp.env 파일에 ROUTER_ID 와 ROUTER_PW 를 넣고 컨테이너를 다시 시작해야 합니다.'}
        </Notice>
      )}

      <div className="mcp-layout">
        <nav className="mcp-clients" aria-label="에이전트">
          {clientGroups.map((g) => (
            <div key={g.id} className="mcp-group">
              <p className="mcp-group-title">{g.label}</p>
              <ul>
                {clients
                  .filter((c) => c.group === g.id)
                  .map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className={`mcp-client ${c.id === client.id ? 'is-on' : ''}`}
                        aria-current={c.id === client.id || undefined}
                        onClick={() => pick(c.id)}
                      >
                        <BrandMark client={c} size={22} />
                        <span>{c.name}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mcp-guide">
          <header className="mcp-guide-head">
            <BrandMark client={client} size={40} />
            <div>
              <h2>{client.name}</h2>
              <p>{client.summary}</p>
            </div>
            {client.docs && (
              <a className="mcp-docs" href={client.docs} target="_blank" rel="noreferrer">
                공식 문서 <Icon name="external" />
              </a>
            )}
          </header>

          <ol className="mcp-steps">
            <li>
              <h3>접속 토큰 발급</h3>
              {token ? (
                <div className="mcp-token">
                  <Notice tone="ok" title="이 토큰은 지금 한 번만 보입니다">
                    아래 설정에 이미 들어가 있습니다. 화면을 떠나면 다시 볼 수 없으니 설정을 먼저 붙여 넣으세요.
                  </Notice>
                  <div className="mcp-token-row">
                    <code className="num">{reveal ? token : `${token.slice(0, 8)}${'•'.repeat(20)}${token.slice(-4)}`}</code>
                    <Button size="s" tone="ghost" onClick={() => setReveal((v) => !v)}>
                      <Icon name={reveal ? 'eye-off' : 'eye'} /> {reveal ? '가리기' : '보기'}
                    </Button>
                    <Button size="s" onClick={() => copy(token, '토큰을')}>
                      <Icon name="copy" /> 복사
                    </Button>
                  </div>
                </div>
              ) : (
                <form
                  className="mcp-issue"
                  onSubmit={(e) => {
                    e.preventDefault()
                    submit()
                  }}
                >
                  <Field label="이름" hint="어느 기기·어느 에이전트인지 알아보기 쉽게">
                    <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={`${client.name} — 내 맥북`} maxLength={60} />
                  </Field>
                  <Field label="권한">
                    <Segmented
                      label="권한"
                      value={scope}
                      onChange={setScope}
                      options={[
                        { value: 'read', label: '읽기 전용' },
                        { value: 'write', label: '읽기 + 컴퓨터 켜기' },
                      ]}
                    />
                  </Field>
                  <div>
                    <Button type="submit" tone="primary" busy={issue.isPending} disabled={unreachable}>
                      토큰 발급
                    </Button>
                  </div>
                </form>
              )}
            </li>

            <li>
              <h3>설정 넣기</h3>
              {client.intro && <p className="mcp-step-text">{client.intro}</p>}
              {client.deeplink && (
                <p>
                  <a
                    className={`btn btn-primary btn-m ${ctx.ready ? '' : 'is-disabled'}`}
                    href={ctx.ready ? client.deeplink(ctx) : undefined}
                    aria-disabled={!ctx.ready}
                  >
                    {client.name} 에 바로 추가
                  </a>
                  {!ctx.ready && <span className="mcp-step-hint">토큰을 먼저 발급하세요.</span>}
                </p>
              )}
              {client.snippets(ctx).map((s, i) => (
                <CodeBlock key={i} code={s.code} caption={s.caption} lang={s.lang} />
              ))}
            </li>

            <li>
              <h3>연결 확인</h3>
              <ul className="mcp-check">
                {client.verify.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
                <li>에이전트에게 “공유기에 지금 연결된 기기 알려줘” 라고 물어보세요.</li>
              </ul>
            </li>
          </ol>

          {client.note && <Notice title="알아 둘 점">{client.note}</Notice>}
        </div>
      </div>

      <Section title="에이전트가 쓸 수 있는 도구" description="읽기 전용 토큰은 상태 조회만, 쓰기 토큰은 컴퓨터 켜기(WOL)까지 할 수 있습니다. 설정 변경은 어떤 토큰으로도 할 수 없습니다.">
        <ul className="mcp-tools">
          {TOOLS.map((t) => (
            <li key={t.name}>
              <code>{t.name}</code>
              <span>{t.body}</span>
              {t.write && <span className="mcp-tool-write">쓰기 토큰</span>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="발급된 토큰" flush>
        {tokens.isLoading ? (
          <Skeleton rows={3} />
        ) : (
          <DataTable
            rows={tokens.data ?? []}
            rowKey={(t) => t.id}
            initialSort={{ key: 'created', dir: 'desc' }}
            empty={<p className="mcp-empty">아직 발급한 토큰이 없습니다.</p>}
            columns={[
              {
                key: 'client',
                header: '에이전트',
                sort: (t) => t.client,
                render: (t) => {
                  const c = clients.find((x) => x.id === t.client)
                  return (
                    <span className="mcp-token-client">
                      {c && <BrandMark client={c} size={18} />}
                      {c?.name ?? t.client}
                    </span>
                  )
                },
              },
              { key: 'name', header: '이름', sort: (t) => t.name, render: (t) => t.name },
              {
                key: 'scope',
                header: '권한',
                sort: (t) => t.scope,
                render: (t) => (t.scope === 'write' ? '읽기·제어' : '읽기 전용'),
              },
              { key: 'hint', header: '끝자리', render: (t) => <span className="num">…{t.hint}</span> },
              { key: 'created', header: '발급', sort: (t) => t.createdAt, render: (t) => <span className="num">{formatDateTime(Date.parse(t.createdAt) / 1000)}</span> },
              {
                key: 'used',
                header: '마지막 사용',
                sort: (t) => t.lastUsedAt ?? '',
                render: (t) => (t.lastUsedAt ? <span className="num">{formatDateTime(Date.parse(t.lastUsedAt) / 1000)}</span> : <span className="mcp-muted">사용 전</span>),
              },
              {
                key: 'actions',
                header: <span className="sr-only">작업</span>,
                align: 'right',
                render: (t) => (
                  <Button size="s" tone="ghost" onClick={() => setToRevoke(t)}>
                    폐기
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Section>

      <Dialog
        open={toRevoke !== null}
        onClose={() => setToRevoke(null)}
        tone="danger"
        title="토큰을 폐기할까요?"
        actions={
          <>
            <Button onClick={() => setToRevoke(null)}>취소</Button>
            <Button
              tone="danger"
              busy={revoke.isPending}
              onClick={async () => {
                if (!toRevoke) return
                try {
                  await revoke.mutateAsync(toRevoke.id)
                  toast('폐기했습니다.')
                  setToRevoke(null)
                } catch (e) {
                  toast(serverError(e), 'bad')
                }
              }}
            >
              폐기
            </Button>
          </>
        }
      >
        <p>
          <b>{toRevoke?.name}</b> 토큰을 쓰는 에이전트는 바로 공유기에 접속할 수 없게 됩니다. 다시 쓰려면 새로 발급해야 합니다.
        </p>
      </Dialog>
    </Page>
  )
}
