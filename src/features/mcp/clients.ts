import antigravity from './brands/antigravity.svg'
import claude from './brands/claude.svg'
import claudecode from './brands/claudecode.svg'
import cline from './brands/cline.svg'
import codex from './brands/codex.svg'
import continueIcon from './brands/continue.svg'
import copilot from './brands/copilot.svg'
import cursor from './brands/cursor.svg'
import devin from './brands/devin.svg'
import geminicli from './brands/geminicli.svg'
import goose from './brands/goose.svg'
import jetbrains from './brands/jetbrains.svg'
import junie from './brands/junie.svg'
import kiro from './brands/kiro.svg'
import lmstudio from './brands/lmstudio.svg'
import mcp from './brands/mcp.svg'
import openai from './brands/openai.svg'
import opencode from './brands/opencode.svg'
import vscode from './brands/vscode.svg'
import warp from './brands/warp.svg'
import windsurf from './brands/windsurf.svg'
import zed from './brands/zed.svg'

/** 고유 색이 없는 단색 로고: 글자색으로 칠한다 */
export const inkIcons = new Set<string>([cline, copilot, cursor, goose, jetbrains, lmstudio, mcp, openai, opencode, vscode, warp, windsurf, zed])

export interface SnippetCtx {
  /** Bearer 헤더로 접속하는 주소 */
  url: string
  /** 토큰이 경로에 들어간 주소 (헤더를 못 넣는 클라이언트용) */
  pathUrl: string
  token: string
  name: string
  /** 토큰을 발급해 실제 값이 들어갔는지 */
  ready: boolean
}

export interface Snippet {
  caption: string
  lang: 'json' | 'toml' | 'yaml' | 'shell'
  code: string
}

export type ClientGroup = 'app' | 'cli' | 'editor' | 'other'

export interface Client {
  id: string
  name: string
  icon: string
  group: ClientGroup
  summary: string
  intro?: string
  snippets: (c: SnippetCtx) => Snippet[]
  deeplink?: (c: SnippetCtx) => string
  verify: string[]
  note?: string
  docs?: string
}

export const clientGroups: { id: ClientGroup; label: string }[] = [
  { id: 'app', label: '채팅 앱' },
  { id: 'cli', label: '터미널 에이전트' },
  { id: 'editor', label: '에디터 · IDE' },
  { id: 'other', label: '그 밖의 클라이언트' },
]

const j = (v: unknown) => JSON.stringify(v, null, 2)
const bearer = (c: SnippetCtx) => ({ Authorization: `Bearer ${c.token}` })
const b64 = (v: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v))))
const mcpServers = (entry: Record<string, unknown>, c: SnippetCtx) => j({ mcpServers: { [c.name]: entry } })

export const clients: Client[] = [
  {
    id: 'claude-ai',
    name: 'Claude',
    icon: claude,
    group: 'app',
    summary: 'claude.ai 웹 · Claude 데스크톱 · 모바일 앱에서 함께 쓰는 커스텀 커넥터',
    intro: '설정 → 커넥터 → 추가 → 커스텀 커넥터 추가 를 열고 아래 값을 넣습니다. 한 번 추가하면 웹·데스크톱·모바일에 모두 나타납니다.',
    snippets: (c) => [
      { caption: '이름', lang: 'shell', code: c.name },
      { caption: '원격 MCP 서버 URL', lang: 'shell', code: c.url },
      { caption: '로그인 방식: API 키 · 전송 방식: Authorization: Bearer · 값', lang: 'shell', code: c.token },
    ],
    verify: ['채팅 입력창의 도구 메뉴에서 iptime 커넥터가 켜져 있는지 확인합니다.'],
    note: 'Team·Enterprise 플랜에서는 API 키가 구성원 전체가 함께 쓰는 값이 됩니다. 사람마다 따로 쓰려면 로그인 방식을 "없음"으로 하고 URL 에 토큰이 들어간 주소를 넣으세요.',
    docs: 'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    icon: openai,
    group: 'app',
    summary: 'ChatGPT 웹의 커스텀 MCP 서버 (개발자 모드)',
    intro: '플러그인 → + → 커스텀 MCP 서버 추가 를 열고, 인증은 "인증 없음"으로 둡니다. ChatGPT 는 고정 토큰 헤더를 지원하지 않아 토큰이 들어간 주소를 씁니다.',
    snippets: (c) => [
      { caption: '이름', lang: 'shell', code: c.name },
      { caption: '서버 URL', lang: 'shell', code: c.pathUrl },
    ],
    verify: ['위험 안내를 확인하고 플러그인으로 만든 뒤, 채팅에서 플러그인을 설치해야 쓸 수 있습니다.'],
    note: '주소 자체가 비밀번호 역할을 합니다. 주소를 남에게 보여 주지 마세요. 회사 워크스페이스는 관리자가 커스텀 서버를 막아 두었을 수 있습니다.',
    docs: 'https://developers.openai.com/api/docs/guides/developer-mode',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    icon: claudecode,
    group: 'cli',
    summary: '터미널에서 명령 한 줄로 추가',
    snippets: (c) => [
      {
        caption: '모든 프로젝트에서 쓰기 (user 범위)',
        lang: 'shell',
        code: `claude mcp add --transport http --scope user ${c.name} ${c.url} --header "Authorization: Bearer ${c.token}"`,
      },
      {
        caption: '또는 프로젝트의 .mcp.json — 토큰은 환경 변수 IPTIME_TOKEN 으로',
        lang: 'json',
        code: mcpServers({ type: 'http', url: c.url, headers: { Authorization: 'Bearer ${IPTIME_TOKEN}' } }, c),
      },
    ],
    verify: ['claude mcp list 에서 iptime 이 Connected 로 보이는지 확인합니다.', '세션 안에서 /mcp 로도 볼 수 있습니다.'],
    note: '.mcp.json 은 저장소에 커밋될 수 있으니 토큰을 직접 쓰지 말고 환경 변수로 넣으세요.',
    docs: 'https://code.claude.com/docs/en/mcp',
  },
  {
    id: 'codex',
    name: 'Codex',
    icon: codex,
    group: 'cli',
    summary: '명령 한 줄로 추가. Codex CLI · IDE 확장 · ChatGPT 데스크톱의 Codex 가 같은 설정을 씁니다',
    snippets: (c) => [
      {
        caption: '명령 한 줄로 추가 — 토큰이 들어간 주소',
        lang: 'shell',
        code: `codex mcp add ${c.name} --url ${c.pathUrl}`,
      },
      {
        caption: '또는 ~/.codex/config.toml 에 헤더로',
        lang: 'toml',
        code: `[mcp_servers.${c.name}]\nurl = "${c.url}"\nhttp_headers = { "Authorization" = "Bearer ${c.token}" }`,
      },
    ],
    verify: ['codex mcp list 에서 iptime 이 보이는지 확인합니다.'],
    note: 'codex mcp add 는 헤더를 직접 넣는 옵션이 없어 토큰이 들어간 주소를 씁니다. 주소 자체가 비밀번호이니 남에게 보여 주지 마세요.',
    docs: 'https://learn.chatgpt.com/docs/extend/mcp?surface=cli',
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    icon: geminicli,
    group: 'cli',
    summary: '터미널에서 명령 한 줄로 추가',
    snippets: (c) => [
      {
        caption: '모든 프로젝트에서 쓰기',
        lang: 'shell',
        code: `gemini mcp add --scope user --transport http --header "Authorization: Bearer ${c.token}" ${c.name} ${c.url}`,
      },
      {
        caption: '또는 ~/.gemini/settings.json',
        lang: 'json',
        code: mcpServers({ url: c.url, type: 'http', headers: bearer(c) }, c),
      },
    ],
    verify: ['세션 안에서 /mcp 로 iptime 도구 목록을 확인합니다.'],
    note: 'Gemini CLI 는 이름에 TOKEN·KEY 가 들어간 환경 변수를 헤더에서 빈 값으로 바꿉니다. 환경 변수를 쓰려면 GEMINI_CLI_IPTIME 처럼 GEMINI_CLI_ 로 시작하는 이름을 쓰세요.',
    docs: 'https://geminicli.com/docs/tools/mcp-server/',
  },
  {
    id: 'copilot-cli',
    name: 'Copilot CLI',
    icon: copilot,
    group: 'cli',
    summary: 'GitHub Copilot 터미널 에이전트',
    snippets: (c) => [
      {
        caption: '명령으로 추가',
        lang: 'shell',
        code: `copilot mcp add --transport http --header "Authorization: Bearer ${c.token}" ${c.name} ${c.url}`,
      },
      {
        caption: '또는 ~/.copilot/mcp-config.json',
        lang: 'json',
        code: mcpServers({ type: 'http', url: c.url, headers: bearer(c), tools: ['*'] }, c),
      },
    ],
    verify: ['세션 안에서 /mcp 로 iptime 이 연결됐는지 확인합니다.'],
    docs: 'https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference',
  },
  {
    id: 'opencode',
    name: 'opencode',
    icon: opencode,
    group: 'cli',
    summary: '명령 한 줄로 추가',
    snippets: (c) => [
      {
        caption: '명령 한 줄로 추가',
        lang: 'shell',
        code: `opencode mcp add ${c.name} --url ${c.url} --header "Authorization=Bearer ${c.token}"`,
      },
      {
        caption: '또는 ~/.config/opencode/opencode.json',
        lang: 'json',
        code: j({
          $schema: 'https://opencode.ai/config.json',
          mcp: { [c.name]: { type: 'remote', url: c.url, enabled: true, oauth: false, headers: bearer(c) } },
        }),
      },
    ],
    verify: ['opencode mcp list 에서 iptime 이 connected 인지 확인합니다.'],
    docs: 'https://opencode.ai/docs/mcp-servers/',
  },
  {
    id: 'goose',
    name: 'Goose',
    icon: goose,
    group: 'cli',
    summary: 'Goose 데스크톱 · CLI',
    deeplink: (c) =>
      `goose://extension?type=streamable_http&url=${encodeURIComponent(c.url)}&id=${c.name}&name=${c.name}&description=${encodeURIComponent('ipTIME 공유기')}&header=${encodeURIComponent(`Authorization=Bearer ${c.token}`)}`,
    snippets: (c) => [
      {
        caption: '또는 ~/.config/goose/config.yaml 의 extensions 아래',
        lang: 'yaml',
        code: `extensions:\n  ${c.name}:\n    enabled: true\n    type: streamable_http\n    name: ${c.name}\n    description: ipTIME 공유기\n    uri: ${c.url}\n    headers:\n      Authorization: Bearer ${c.token}\n    timeout: 300`,
      },
    ],
    verify: ['데스크톱 앱은 확장 화면에서 값을 한 번 더 보여 주고 확인을 받습니다.'],
    docs: 'https://github.com/aaif-goose/goose',
  },
  {
    id: 'kiro',
    name: 'Kiro',
    icon: kiro,
    group: 'cli',
    summary: 'Kiro IDE · Kiro CLI (예전 Amazon Q Developer CLI)',
    deeplink: (c) =>
      `https://kiro.dev/launch/mcp/add?name=${c.name}&config=${encodeURIComponent(JSON.stringify({ url: c.url, headers: bearer(c) }))}`,
    snippets: (c) => [
      { caption: '또는 명령 한 줄로 추가 — 토큰이 들어간 주소', lang: 'shell', code: `kiro-cli mcp add --name ${c.name} --url ${c.pathUrl} --scope global` },
      { caption: '또는 ~/.kiro/settings/mcp.json — IDE 와 CLI 가 함께 씀', lang: 'json', code: mcpServers({ url: c.url, headers: bearer(c) }, c) },
    ],
    verify: ['kiro-cli mcp list 또는 IDE 의 MCP 패널에서 iptime 을 확인합니다.'],
    docs: 'https://kiro.dev/docs/mcp/configuration/',
  },
  {
    id: 'devin',
    name: 'Devin CLI',
    icon: devin,
    group: 'cli',
    summary: '~/.config/devin/mcp_config.json 에 추가',
    snippets: (c) => [
      { caption: '~/.config/devin/mcp_config.json', lang: 'json', code: mcpServers({ url: c.url, transport: 'http', headers: bearer(c) }, c) },
    ],
    verify: ['devin mcp list 에서 iptime 을 확인합니다.'],
    docs: 'https://docs.devin.ai/cli/extensibility/mcp/configuration.md',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    icon: cursor,
    group: 'editor',
    summary: '버튼 한 번으로 추가하거나 ~/.cursor/mcp.json 에 붙여 넣기',
    deeplink: (c) => `cursor://anysphere.cursor-deeplink/mcp/install?name=${c.name}&config=${encodeURIComponent(b64({ url: c.url, headers: bearer(c) }))}`,
    snippets: (c) => [{ caption: '또는 ~/.cursor/mcp.json', lang: 'json', code: mcpServers({ url: c.url, headers: bearer(c) }, c) }],
    verify: ['설정 → MCP 에서 iptime 옆 표시가 초록색인지 확인합니다.'],
    docs: 'https://docs.grok.com/build/agents-window/mcp',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    icon: vscode,
    group: 'editor',
    summary: 'GitHub Copilot 에이전트 모드에서 사용',
    deeplink: (c) =>
      `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: c.name, type: 'http', url: c.url, headers: bearer(c) }))}`,
    snippets: (c) => [
      {
        caption: '또는 명령 한 줄로 추가',
        lang: 'shell',
        code: `code --add-mcp '${JSON.stringify({ name: c.name, type: 'http', url: c.url, headers: bearer(c) })}'`,
      },
      {
        caption: '또는 ~/.copilot/mcp-config.json — 토큰은 환경 변수 IPTIME_TOKEN 으로',
        lang: 'json',
        code: mcpServers({ type: 'http', url: c.url, headers: { Authorization: 'Bearer ${IPTIME_TOKEN}' }, tools: ['*'] }, c),
      },
    ],
    verify: ['명령 팔레트 → MCP: List Servers 에서 iptime 이 실행 중인지 확인합니다.'],
    note: '바로 추가 버튼과 code --add-mcp 는 VS Code 의 예전 형식(.vscode/mcp.json)으로 저장됩니다. 헤더가 링크로 그대로 전달되는지는 확인되지 않았으니, 안 되면 위의 파일 방식을 쓰세요.',
    docs: 'https://code.visualstudio.com/docs/agents/reference/mcp-configuration',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    icon: windsurf,
    group: 'editor',
    summary: 'Windsurf (Devin Desktop) 의 Cascade',
    intro: 'Cascade → MCP 메뉴 → MCP 설정 파일 열기 를 누르고 아래 내용을 붙여 넣은 뒤 새로고침합니다.',
    snippets: (c) => [{ caption: 'mcp_config.json', lang: 'json', code: mcpServers({ serverUrl: c.url, headers: bearer(c) }, c) }],
    verify: ['Cascade 의 MCP 목록에서 iptime 도구가 보이는지 확인합니다.'],
    note: '열리는 파일 위치는 버전마다 다릅니다(~/.config/devin/mcp_config.json 또는 ~/.codeium/windsurf/mcp_config.json). 메뉴로 연 파일에 넣으세요.',
    docs: 'https://docs.windsurf.com/plugins/cascade/mcp',
  },
  {
    id: 'zed',
    name: 'Zed',
    icon: zed,
    group: 'editor',
    summary: 'settings.json 의 context_servers',
    snippets: (c) => [
      { caption: '~/.config/zed/settings.json 에 추가', lang: 'json', code: j({ context_servers: { [c.name]: { url: c.url, headers: bearer(c) } } }) },
    ],
    verify: ['에이전트 패널 설정에서 iptime 옆 표시가 초록색인지 확인합니다.'],
    docs: 'https://zed.dev/docs/ai/mcp',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    icon: antigravity,
    group: 'editor',
    summary: 'Google Antigravity 앱 · IDE · agy CLI',
    snippets: (c) => [
      { caption: '명령으로 추가', lang: 'shell', code: `agy mcp add --type http -H "Authorization: Bearer ${c.token}" ${c.name} ${c.url}` },
      { caption: '또는 ~/.gemini/config/mcp_config.json', lang: 'json', code: mcpServers({ serverUrl: c.url, headers: bearer(c) }, c) },
    ],
    verify: ['에이전트 설정의 MCP 서버 목록에서 iptime 을 확인합니다.'],
    docs: 'https://antigravity.google/docs/mcp/',
  },
  {
    id: 'cline',
    name: 'Cline',
    icon: cline,
    group: 'editor',
    summary: 'VS Code · JetBrains 확장과 CLI',
    intro: '확장에서는 MCP 서버 아이콘 → Configure → Configure MCP Servers 로 파일을 엽니다.',
    snippets: (c) => [
      {
        caption: 'cline_mcp_settings.json',
        lang: 'json',
        code: mcpServers({ type: 'streamableHttp', url: c.url, headers: bearer(c), disabled: false, autoApprove: [] }, c),
      },
      { caption: '또는 CLI', lang: 'shell', code: `cline mcp add ${c.name} ${c.url} --transport http --header "Authorization: Bearer ${c.token}" --yes` },
    ],
    verify: ['MCP 서버 목록에서 iptime 이 초록색인지 확인합니다.'],
    note: '"type": "streamableHttp" 를 빼면 예전 SSE 방식으로 접속을 시도해 실패합니다.',
    docs: 'https://docs.cline.bot/mcp/configuring-mcp-servers',
  },
  {
    id: 'continue',
    name: 'Continue',
    icon: continueIcon,
    group: 'editor',
    summary: 'VS Code · JetBrains 확장. 에이전트 모드에서만 MCP 를 씁니다',
    snippets: (c) => [
      {
        caption: '<작업 폴더>/.continue/mcpServers/iptime.yaml',
        lang: 'yaml',
        code: `name: ${c.name}\nversion: 0.0.1\nschema: v1\nmcpServers:\n  - name: ${c.name}\n    type: streamable-http\n    url: ${c.url}\n    apiKey: ${c.token}`,
      },
    ],
    verify: ['에이전트 모드로 바꾼 뒤 도구 목록에서 iptime 을 확인합니다.'],
    docs: 'https://docs.continue.dev/customize/deep-dives/mcp',
  },
  {
    id: 'junie',
    name: 'Junie',
    icon: junie,
    group: 'editor',
    summary: 'JetBrains Junie (IDE 플러그인 · CLI)',
    snippets: (c) => [{ caption: '~/.junie/mcp/mcp.json', lang: 'json', code: mcpServers({ url: c.url, headers: bearer(c) }, c) }],
    verify: ['Junie 에서 /mcp 로 iptime 을 확인합니다.'],
    docs: 'https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html',
  },
  {
    id: 'jetbrains-ai',
    name: 'JetBrains AI',
    icon: jetbrains,
    group: 'editor',
    summary: 'IntelliJ · PyCharm 등의 AI Assistant',
    intro: '설정 → Tools → AI Assistant → Model Context Protocol (MCP) → 추가 → HTTP 를 고르고 붙여 넣습니다. 헤더 지원이 문서에 없어 토큰이 들어간 주소를 씁니다.',
    snippets: (c) => [{ caption: 'HTTP 연결', lang: 'json', code: mcpServers({ url: c.pathUrl }, c) }],
    verify: ['MCP 목록에서 iptime 의 상태를 확인합니다.'],
    docs: 'https://www.jetbrains.com/help/ai-assistant/mcp.html',
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    icon: lmstudio,
    group: 'other',
    summary: '로컬 모델로 MCP 도구 쓰기 (0.3.17 이상)',
    deeplink: (c) => `lmstudio://add_mcp?name=${c.name}&config=${encodeURIComponent(b64({ url: c.url, headers: bearer(c) }))}`,
    snippets: (c) => [{ caption: '또는 Program 탭 → Install → Edit mcp.json', lang: 'json', code: mcpServers({ url: c.url, headers: bearer(c) }, c) }],
    verify: ['채팅 옆 Program 탭에서 iptime 이 켜져 있는지 확인합니다.'],
    docs: 'https://lmstudio.ai/docs/app/mcp',
  },
  {
    id: 'warp',
    name: 'Warp',
    icon: warp,
    group: 'other',
    summary: '설정 → MCP Servers → + Add 에 붙여 넣기',
    snippets: (c) => [{ caption: 'MCP 서버 JSON', lang: 'json', code: mcpServers({ url: c.url, headers: bearer(c) }, c) }],
    verify: ['MCP Servers 목록에서 iptime 이 Running 인지 확인합니다.'],
    docs: 'https://docs.warp.dev/agent-platform/capabilities/mcp',
  },
  {
    id: 'generic',
    name: '그 밖의 클라이언트',
    icon: mcp,
    group: 'other',
    summary: '원격 서버를 지원하지 않는 클라이언트는 mcp-remote 로 연결',
    intro: 'Streamable HTTP 를 지원하면 접속 주소와 Authorization 헤더만 넣으면 됩니다. 로컬(stdio) 서버만 지원하면 Node.js 가 설치된 상태에서 mcp-remote 다리를 씁니다.',
    snippets: (c) => [
      { caption: '직접 연결', lang: 'shell', code: `URL: ${c.url}\nAuthorization: Bearer ${c.token}` },
      {
        caption: 'stdio 전용 클라이언트 (예: claude_desktop_config.json)',
        lang: 'json',
        code: mcpServers(
          { command: 'npx', args: ['-y', 'mcp-remote', c.url, '--header', 'Authorization:${AUTH_HEADER}'], env: { AUTH_HEADER: `Bearer ${c.token}` } },
          c,
        ),
      },
    ],
    verify: ['클라이언트의 MCP 목록에서 iptime 도구 9개(읽기 토큰은 8개)가 보이는지 확인합니다.'],
    docs: 'https://github.com/geelen/mcp-remote',
  },
]
