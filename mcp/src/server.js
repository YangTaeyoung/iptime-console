import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { RouterClient } from './router.js'
import { TokenStore } from './tokens.js'
import { registerTools } from './tools.js'
import { UsageRecorder, dayOf } from './usage.js'
import { LiveSampler } from './live.js'
import { EventLog } from './events.js'
import { DeviceBook } from './devices.js'
import { LinkWatcher } from './watch.js'
import { QualityProbe } from './quality.js'
import { BackupKeeper } from './backup.js'
import { AccessVerifier } from './access.js'
import { HistoryGateway } from './history.js'
import { AUTOLOGIN_COOKIE, AUTOLOGIN_DAYS, AutoLoginStore } from './autologin.js'

const env = process.env
const PORT = Number(env.PORT ?? 8787)
const PUBLIC_ORIGIN = env.PUBLIC_ORIGIN ?? `http://localhost:${PORT}`
const MAX_BODY = 1 << 20

const router = new RouterClient({ url: env.ROUTER_URL ?? 'http://192.168.0.1', id: env.ROUTER_ID, pw: env.ROUTER_PW })
router.session = env.ROUTER_SESSION || null
const tokens = new TokenStore(env.TOKEN_FILE ?? '/data/tokens.json')
await tokens.load()
const DATA = env.DATA_DIR ?? '/data'
const events = new EventLog(`${DATA}/events.jsonl`)
await events.load()
const book = new DeviceBook(DATA, { onNew: (d) => events.add({ type: 'new_device', ...d }) })
await book.load()
const usage = new UsageRecorder(router, env.USAGE_DIR ?? `${DATA}/usage`, { onStations: (list, nodeOf) => book.observe(list, nodeOf) })
const live = new LiveSampler(router)
const watcher = new LinkWatcher(router, events)
const quality = new QualityProbe(`${DATA}/quality`, events)
const backups = new BackupKeeper(router, `${DATA}/backups`, events)
const routerReady = router.configured || !!router.session
const access = new AccessVerifier({ team: env.ACCESS_TEAM, aud: env.ACCESS_AUD })
const autologin = new AutoLoginStore(`${DATA}/autologin.json`)
await autologin.load()
const SECURE = PUBLIC_ORIGIN.startsWith('https://')
const history = new HistoryGateway(router)
if (routerReady) {
  usage.start()
  live.start()
  watcher.start()
  backups.start()
}
if (env.QUALITY !== 'off') quality.start()
setInterval(() => book.flush().catch((e) => console.error('device book', e)), 60_000).unref()
setInterval(() => tokens.dirty && tokens.save().catch((e) => console.error('token save', e)), 60_000).unref()

const INSTRUCTIONS =
  '집 공유기(ipTIME AX3000M, 메시 3대)의 상태를 읽는 도구 모음입니다. ' +
  '기기 이름은 사용자가 붙인 한국어 이름이 많습니다. 신호 세기(dBm)는 0에 가까울수록 강하며 -65 이상이면 양호합니다. ' +
  '처리량 단위는 bps(초당 비트)입니다.'

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 })
    chunks.push(c)
  }
  if (!size) return undefined
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('invalid json'), { status: 400 })
  }
}

const adminSeen = new Map()
const ADMIN_TTL = 60_000

/** 같은 세션을 ADMIN_TTL 동안은 다시 묻지 않는다. */
async function isAdmin(session) {
  if (!session) return false
  const until = adminSeen.get(session)
  if (until && until > Date.now()) return true
  const ok = await router.isAdminSession(session)
  if (ok) adminSeen.set(session, Date.now() + ADMIN_TTL)
  else adminSeen.delete(session)
  if (adminSeen.size > 100) for (const [k, v] of adminSeen) if (v <= Date.now()) adminSeen.delete(k)
  return ok
}

/** Access 가 인증한 이메일. Access 설정이 없으면 localhost 출처에서만 'local' 로 본다. */
async function accessEmail(req) {
  if (access.configured) return access.email(req.headers['cf-access-jwt-assertion']).catch(() => null)
  return req.headers.origin?.startsWith('http://localhost') ? 'local' : null
}

function autoCookie(value, maxAge) {
  return `${AUTOLOGIN_COOKIE}=${value}; Path=/mcp-admin/autologin; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${SECURE ? '; Secure' : ''}`
}

let lastAutoLogin = 0

/** 자동 로그인: 등록된 브라우저 토큰과 Access 이메일이 맞으면 서버 계정으로 공유기 세션을 열어 쿠키로 건넨다. */
async function autoLoginRoutes(req, res, path) {
  if (path === '/autologin/session' && req.method === 'POST') {
    const email = await accessEmail(req)
    const secret = cookie(req, AUTOLOGIN_COOKIE)
    const hit = email && (await autologin.use(secret, email))
    if (!hit) return send(res, 401, { error: '자동 로그인이 등록되지 않았거나 만료됐습니다' }, secret ? { 'set-cookie': autoCookie('', 0) } : {})
    if (Date.now() - lastAutoLogin < 3_000) return send(res, 429, { error: '잠시 뒤 다시 시도하세요' })
    lastAutoLogin = Date.now()
    const session = await router.newSession()
    return send(res, 200, { ok: true }, {
      'set-cookie': [`efm_session_id=${session}; Path=/; SameSite=Lax${SECURE ? '; Secure' : ''}`, autoCookie(secret, AUTOLOGIN_DAYS * 86_400)],
    })
  }
  if (path === '/autologin' && req.method === 'DELETE') {
    await autologin.revokeSecret(cookie(req, AUTOLOGIN_COOKIE))
    return send(res, 200, { ok: true }, { 'set-cookie': autoCookie('', 0) })
  }
  return null
}

function cookie(req, name) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? '')
  return m?.[1]
}

/** 관리 API: 브라우저의 공유기 관리자 세션으로만 접근한다. 쓰기 요청은 같은 출처에서 온 것만 받는다. */
async function admin(req, res, path) {
  if (req.method !== 'GET' && req.headers.origin !== PUBLIC_ORIGIN && !req.headers.origin?.startsWith('http://localhost'))
    return send(res, 403, { error: '다른 출처의 요청입니다' })
  if (path === '/public' && req.method === 'GET') {
    const agents = [...watcher.nodes.values()]
    return send(res, 200, {
      model: 'ipTIME AX3000M',
      wan: watcher.wan,
      internet: quality.last ? { ok: quality.last.ms != null && !quality.isDown(), ms: quality.last.ms, at: quality.last.at } : null,
      mesh: agents.length ? { online: agents.filter(Boolean).length + 1, total: agents.length + 1 } : null,
    })
  }
  if (path.startsWith('/autologin') && (await autoLoginRoutes(req, res, path)) !== null) return
  if (!(await isAdmin(cookie(req, 'efm_session_id'))))
    return send(res, 401, { error: '공유기 관리자로 로그인해야 합니다' })

  if (path === '/autologin' && req.method === 'POST') {
    if (!routerReady) return send(res, 409, { error: '서버에 공유기 계정이 없어 자동 로그인을 쓸 수 없습니다' })
    const email = await accessEmail(req)
    if (!email) return send(res, 403, { error: 'Cloudflare Access 로그인을 확인하지 못했습니다' })
    await autologin.revokeSecret(cookie(req, AUTOLOGIN_COOKIE))
    const body = (await readBody(req)) ?? {}
    const secret = await autologin.create({ email, device: body.device })
    return send(res, 201, { ok: true }, { 'set-cookie': autoCookie(secret, AUTOLOGIN_DAYS * 86_400) })
  }
  if (path === '/autologin/devices' && req.method === 'GET') {
    const mine = cookie(req, AUTOLOGIN_COOKIE)
    const current = mine ? autologin.items.find((t) => t.hash === createHash('sha256').update(mine).digest('hex'))?.id : null
    return send(res, 200, { enabled: routerReady, days: AUTOLOGIN_DAYS, devices: autologin.list().map((d) => ({ ...d, current: d.id === current })) })
  }
  const autoDel = /^\/autologin\/devices\/([0-9a-f-]{36})$/.exec(path)
  if (autoDel && req.method === 'DELETE') {
    return (await autologin.revoke(autoDel[1])) ? send(res, 200, { ok: true }) : send(res, 404, { error: '없는 항목입니다' })
  }

  if (path === '/status' && req.method === 'GET') {
    let routerLogin = 'ok'
    try {
      await router.call('session/info')
    } catch (e) {
      routerLogin = e.message
    }
    return send(res, 200, { endpoint: `${PUBLIC_ORIGIN}/mcp`, routerConfigured: router.configured, routerLogin })
  }
  if (path === '/live' && req.method === 'GET') {
    const since = Number(new URL(req.url ?? '/', 'http://local').searchParams.get('since')) || 0
    return send(res, 200, { available: router.configured || !!router.session, ...live.snapshot(since) })
  }
  if (path === '/history' && req.method === 'POST') {
    if (!routerReady) return send(res, 409, { error: '서버에 공유기 계정이 없어 이력을 조회할 수 없습니다' })
    const body = (await readBody(req)) ?? {}
    if (!HistoryGateway.allowed(body.method)) return send(res, 400, { error: '허용하지 않는 조회입니다' })
    try {
      const out = await history.query(body.method, body.params)
      if (out.paused) return send(res, 503, { error: `${out.reason}. 공유기 부담을 줄이려고 ${new Date(out.retryAt).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}까지 이력 조회를 멈춥니다.`, retryAt: out.retryAt })
      return send(res, 200, out)
    } catch (e) {
      return send(res, 400, { error: e.message })
    }
  }
  if (path === '/devices' && req.method === 'GET') return send(res, 200, book.snapshot())
  const alias = /^\/devices\/([0-9A-Fa-f:]{17})$/.exec(path)
  if (alias && req.method === 'PUT') {
    const body = (await readBody(req)) ?? {}
    await book.setAlias(alias[1], body.alias)
    return send(res, 200, book.snapshot())
  }
  if (path === '/events' && req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://local').searchParams
    const limit = Math.min(500, Number(q.get('limit')) || 100)
    return send(res, 200, { events: events.list({ limit, types: q.get('types')?.split(',') }) })
  }
  if (path === '/quality' && req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://local').searchParams
    const re = /^\d{4}-\d{2}-\d{2}$/
    const today = dayOf(new Date())
    const from = re.test(q.get('from') ?? '') ? q.get('from') : today
    const to = re.test(q.get('to') ?? '') ? q.get('to') : today
    const date = re.test(q.get('date') ?? '') ? q.get('date') : null
    return send(res, 200, { ...(await quality.summary(from, to)), detail: date ? await quality.dayDetail(date) : null })
  }
  if (path === '/backups' && req.method === 'GET') return send(res, 200, { backups: await backups.list(), enabled: routerReady })
  if (path === '/backups' && req.method === 'POST') {
    if (!routerReady) return send(res, 409, { error: '서버에 공유기 계정이 없어 백업할 수 없습니다' })
    return send(res, 201, { name: await backups.take() })
  }
  const bk = /^\/backups\/(\d{4}-\d{2}-\d{2}\.config)$/.exec(path)
  if (bk && req.method === 'GET') {
    const buf = await backups.read(bk[1])
    if (!buf) return send(res, 404, { error: '없는 백업입니다' })
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="Backup_AX3000M_${bk[1]}"`, 'cache-control': 'no-store' })
    return res.end(buf)
  }
  if (path === '/usage' && req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://local').searchParams
    const today = dayOf(new Date())
    const re = /^\d{4}-\d{2}-\d{2}$/
    const from = re.test(q.get('from') ?? '') ? q.get('from') : today
    const to = re.test(q.get('to') ?? '') ? q.get('to') : today
    return send(res, 200, await usage.range(from, to))
  }
  if (path === '/tokens' && req.method === 'GET') return send(res, 200, { tokens: tokens.list() })
  if (path === '/tokens' && req.method === 'POST') {
    const body = (await readBody(req)) ?? {}
    if (!body.name || !body.client) return send(res, 400, { error: 'name, client 가 필요합니다' })
    return send(res, 201, await tokens.create(body))
  }
  const del = /^\/tokens\/([0-9a-f-]{36})$/.exec(path)
  if (del && req.method === 'DELETE') {
    return (await tokens.revoke(del[1])) ? send(res, 204, {}) : send(res, 404, { error: '없는 토큰입니다' })
  }
  return send(res, 404, { error: 'not found' })
}

async function mcp(req, res, pathToken) {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1]
  const token = tokens.verify(bearer ?? pathToken)
  if (!token) return send(res, 401, { jsonrpc: '2.0', error: { code: -32001, message: '유효한 접속 토큰이 필요합니다' }, id: null })

  const body = req.method === 'POST' ? await readBody(req) : undefined
  const server = new McpServer({ name: 'iptime', version: '0.1.0' }, { instructions: INSTRUCTIONS })
  registerTools(server, router, token.scope, usage, { book, events, quality })
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    transport.close()
    server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, body)
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local')
  const path = url.pathname
  try {
    if (path === '/healthz') return send(res, 200, { ok: true })
    if (path.startsWith('/mcp-admin/')) return await admin(req, res, path.slice('/mcp-admin'.length))
    if (path === '/mcp' || path === '/mcp/') return await mcp(req, res)
    const t = /^\/mcp\/t\/([A-Za-z0-9_-]+)\/?$/.exec(path)
    if (t) return await mcp(req, res, t[1])
    send(res, 404, { error: 'not found' })
  } catch (e) {
    console.error(req.method, path, e)
    if (!res.headersSent) send(res, e.status ?? 500, { error: e.status ? e.message : '서버 오류' })
  }
}).listen(PORT, () => console.log(`iptime-mcp listening on :${PORT}`))
