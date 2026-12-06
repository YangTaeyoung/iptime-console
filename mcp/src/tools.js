import { z } from 'zod'

const json = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const READ = { readOnlyHint: true, openWorldHint: false }

const bandName = { '2g': '2.4GHz', '5g': '5GHz', '6g': '6GHz' }
const MAC = /^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/i

function shapeStation(s, nodeName) {
  const w = s.connection?.wireless
  return {
    name: s.info?.name || s.info?.product_name || null,
    ip: s.info?.ip ?? null,
    mac: s.mac,
    ipType: s.info?.type ?? null,
    connection: s.connection?.type ?? null,
    node: nodeName(s.connection?.upstream_mac) ?? null,
    wiredPort: s.connection?.wired?.port ?? null,
    band: w ? (bandName[String(w.bss).split('.')[0]] ?? w.bss) : null,
    rssiDbm: w?.rssi ?? null,
    linkDownMbps: w?.down_speed ?? null,
    linkUpMbps: w?.up_speed ?? null,
    connectedSeconds: w?.duration ?? null,
    downBytes: w?.down_bytes ?? s.connection?.wired?.down_bytes ?? null,
    upBytes: w?.up_bytes ?? s.connection?.wired?.up_bytes ?? null,
  }
}

/** easymesh/show/agent 에서 비밀값(radiolist 등)을 빼고 토폴로지만 남긴다. */
function shapeMesh(raw) {
  const pick = (a, role) => ({
    role,
    name: a.nickname || a.product_name,
    model: a.product_name,
    mac: a.mac,
    upstreamMac: a.upstream_mac && !/^(00:){5}00$/.test(a.upstream_mac) ? a.upstream_mac : null,
    backhaul: a.connection,
    linkMbps: a.link ?? null,
    status: a.status,
    configSync: a['apcp-status'] ?? null,
  })
  return [...(raw?.controller ?? []).map((a) => pick(a, 'controller')), ...(raw?.agent ?? []).map((a) => pick(a, 'agent'))]
}

async function meshNames(router) {
  const raw = await router.call('easymesh/show/agent').catch(() => null)
  const nodes = raw ? shapeMesh(raw) : null
  const map = new Map((nodes ?? []).map((n) => [n.mac.toUpperCase(), n.name]))
  return { nodes, nameOf: (mac) => (mac ? map.get(String(mac).toUpperCase()) : undefined) }
}

/** scope: 'read' | 'write' — write 토큰이면 쓰기 도구도 등록한다. */
export function registerTools(server, router, scope, usage, { book, events, quality } = {}) {
  if (usage)
    server.registerTool(
      'usage_stats',
      {
        title: '인터넷 사용량 통계',
        description:
          '날짜별 인터넷(WAN) 총 사용량과 기기별 사용량(바이트)을 돌려준다. 콘솔 서버가 1분마다 기록한 값이며, 기록을 시작하기 전 날짜는 비어 있다. 날짜는 한국 시간(YYYY-MM-DD).',
        inputSchema: {
          from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('시작일 (포함)'),
          to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('종료일 (포함)'),
          top: z.number().int().min(1).max(200).default(20).describe('사용량 상위 기기 수'),
        },
        annotations: READ,
      },
      async ({ from, to, top }) => {
        const r = await usage.range(from, to)
        return json({
          from: r.from,
          to: r.to,
          collectingSince: r.collecting.since,
          days: r.days.map((d) => ({ date: d.date, internetDownBytes: d.wanDown, internetUpBytes: d.wanUp })),
          totalInternetDownBytes: r.days.reduce((a, d) => a + d.wanDown, 0),
          totalInternetUpBytes: r.days.reduce((a, d) => a + d.wanUp, 0),
          devices: r.devices.slice(0, top).map((d) => ({ name: d.name, mac: d.mac, node: d.node, downBytes: d.down, upBytes: d.up })),
        })
      },
    )

  server.registerTool(
    'router_status',
    {
      title: '공유기 상태 요약',
      description: '모델·펌웨어·가동 시간·인터넷(WAN) 연결 상태·외부 IP·접속 기기 수·메시 노드 상태를 한 번에 돌려준다.',
      annotations: READ,
    },
    async () => {
      const [product, sys, wan, stations, mesh] = await Promise.all([
        router.call('product/info'),
        router.call('system/info'),
        router.call('network/interface/wan1/info'),
        router.call('network/interface/lan/stations').catch(() => []),
        meshNames(router),
      ])
      return json({
        model: product?.name,
        firmware: product?.version,
        uptimeSeconds: sys?.uptime,
        internet: {
          online: wan?.link === true && wan?.status === 'up',
          type: wan?.type,
          status: wan?.status,
          protocolStatus: wan?.protocol_status,
          publicIp: wan?.ip,
          gateway: wan?.gateway,
          linkSpeed: sys?.wan_link,
          connectedSeconds: wan?.connected_period,
        },
        devices: {
          total: stations.length,
          wired: stations.filter((s) => s.connection?.type === 'wired').length,
          wireless: stations.filter((s) => s.connection?.type === 'wireless').length,
        },
        meshNodes: mesh.nodes?.map((n) => ({ name: n.name, role: n.role, status: n.status, backhaul: n.backhaul })) ?? null,
      })
    },
  )

  server.registerTool(
    'list_devices',
    {
      title: '접속 기기 목록',
      description:
        '지금 공유기에 붙어 있는 기기를 돌려준다. 사용자가 붙인 별명(alias)·제조사 추정(vendor)·처음 본 시각·이름·IP·MAC·유선/무선·붙은 메시 노드·와이파이 대역·신호 세기(dBm, 0에 가까울수록 강함)·누적 트래픽.',
      inputSchema: {
        search: z.string().optional().describe('이름·IP·MAC 일부로 거르기'),
        node: z.string().optional().describe('메시 노드 이름(예: 거실 공유기)으로 거르기'),
      },
      annotations: READ,
    },
    async ({ search, node }) => {
      const [stations, mesh] = await Promise.all([router.call('network/interface/lan/stations'), meshNames(router)])
      let rows = stations.map((s) => {
        const r = shapeStation(s, mesh.nameOf)
        const key = String(s.mac).toUpperCase()
        return { ...r, alias: book?.aliases[key] ?? null, vendor: book?.vendor(key) ?? null, firstSeen: book?.seen[key]?.firstSeen ?? null }
      })
      if (search) {
        const q = search.toLowerCase()
        rows = rows.filter((r) => [r.alias, r.name, r.ip, r.mac, r.vendor].some((v) => v && String(v).toLowerCase().includes(q)))
      }
      if (node) rows = rows.filter((r) => r.node && r.node.includes(node))
      return json({ count: rows.length, devices: rows })
    },
  )

  if (events)
    server.registerTool(
      'recent_alerts',
      {
        title: '이상 징후 기록',
        description:
          '서버가 지켜본 변화: 처음 보는 기기 접속(new_device), 메시 노드 끊김/복구(node_down/node_up), WAN 링크 끊김/복구(wan_down/wan_up), 바깥 인터넷 응답 없음/복구(internet_down/internet_up, seconds=끊긴 시간), 설정 백업 실패.',
        inputSchema: { limit: z.number().min(1).max(200).default(30), types: z.array(z.string()).optional().describe('이 종류만') },
        annotations: READ,
      },
      async ({ limit, types }) => json({ events: events.list({ limit, types }) }),
    )

  if (quality)
    server.registerTool(
      'internet_quality',
      {
        title: '인터넷 품질 기록',
        description:
          '서버가 15초마다 1.1.1.1·8.8.8.8 에 TCP 연결 시간을 잰 기록의 날짜별 요약: 평균·최대 응답(ms), 실패 수, 전부 실패한 분 수. 날짜는 KST YYYY-MM-DD.',
        inputSchema: { from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) },
        annotations: READ,
      },
      async ({ from, to }) => json(await quality.summary(from, to)),
    )

  server.registerTool(
    'get_traffic',
    {
      title: '실시간 트래픽',
      description:
        '포트별 바이트 카운터를 두 번 읽어 그 사이의 처리량(bps)을 계산한다. 인터넷(WAN) 다운로드/업로드와 LAN 포트별 값을 돌려준다.',
      inputSchema: { seconds: z.number().min(1).max(10).default(3).describe('측정 간격(초)') },
      annotations: READ,
    },
    async ({ seconds }) => {
      const a = await router.call('port/stat/get')
      const t0 = Date.now()
      await sleep(seconds * 1000)
      const b = await router.call('port/stat/get')
      const dt = (Date.now() - t0) / 1000
      const key = (p) => `${p.type}${p.port}`
      const prev = new Map(a.map((p) => [key(p), p]))
      const ports = b.map((p) => {
        const o = prev.get(key(p))
        const rx = o ? Math.max(0, ((p.rx.byte - o.rx.byte) * 8) / dt) : 0
        const tx = o ? Math.max(0, ((p.tx.byte - o.tx.byte) * 8) / dt) : 0
        return { port: p.type === 'wan' ? 'WAN' : `LAN${p.port}`, rxBps: Math.round(rx), txBps: Math.round(tx) }
      })
      const wan = ports.find((p) => p.port === 'WAN')
      return json({
        intervalSeconds: Math.round(dt * 10) / 10,
        internet: wan ? { downloadBps: wan.rxBps, uploadBps: wan.txBps } : null,
        ports,
      })
    },
  )

  server.registerTool(
    'get_mesh',
    {
      title: '메시 토폴로지',
      description: 'EasyMesh 컨트롤러와 에이전트(보조 공유기)의 연결 구조·백홀 방식·상태를 돌려준다. 비밀번호 같은 무선 비밀값은 포함하지 않는다.',
      annotations: READ,
    },
    async () => json({ nodes: (await router.call('easymesh/show/agent').then(shapeMesh)) }),
  )

  server.registerTool(
    'recent_events',
    {
      title: '최근 이벤트 로그',
      description: '공유기 시스템 로그를 최신순으로 돌려준다. 기기 연결·해제, IP 할당, 로그인, 보안 차단 등.',
      inputSchema: {
        count: z.number().int().min(1).max(200).default(40),
        before: z.number().int().optional().describe('이 id 보다 오래된 항목부터 (페이지 넘기기)'),
        search: z.string().optional().describe('메시지에 포함된 글자로 거르기'),
      },
      annotations: READ,
    },
    async ({ count, before, search }) => {
      const params = before === undefined ? { count } : { count, before }
      let rows = (await router.call('syslog/show', params)) ?? []
      if (search) rows = rows.filter((r) => String(r.message).includes(search))
      return json({ events: rows.map((r) => ({ id: r.id, time: r.timestamp, level: r.level, message: r.message })) })
    },
  )

  server.registerTool(
    'list_port_forwards',
    {
      title: '포트포워드 규칙',
      description: '바깥 포트를 집 안 기기로 넘기는 규칙 목록. 사용자가 만든 규칙과 UPnP 로 자동 생성된 규칙을 구분한다.',
      annotations: READ,
    },
    async () => json(await router.call('portforward/get')),
  )

  server.registerTool(
    'list_dhcp',
    {
      title: 'DHCP 임대·고정 할당',
      description: '공유기가 나눠 준 IP 주소 목록(남은 임대 시간 포함)과 MAC 에 고정된 주소 목록.',
      annotations: READ,
    },
    async () => {
      const [leases, reserved] = await Promise.all([
        router.call('dhcpd/lease/show'),
        router.call('dhcpd/reservedaddr/show', 'lan').catch(() => []),
      ])
      return json({
        leases: (leases ?? []).map((l) => ({ ip: l.ip, mac: l.mac, name: l.desc || null, remainingSeconds: l.remaining })),
        reserved,
      })
    },
  )

  server.registerTool(
    'list_wol_targets',
    {
      title: 'WOL 등록 기기',
      description: 'Wake on LAN 으로 켤 수 있게 등록된 컴퓨터 목록.',
      annotations: READ,
    },
    async () => json(await router.call('wol/show')),
  )

  if (scope !== 'write') return

  server.registerTool(
    'wake_device',
    {
      title: '컴퓨터 켜기 (WOL)',
      description: '지정한 MAC 주소로 Wake on LAN 신호를 보낸다. 대상 컴퓨터가 WOL 을 켜 둔 상태여야 한다.',
      inputSchema: { mac: z.string().regex(MAC).describe('예: AA:BB:CC:DD:EE:FF') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ mac }) => {
      await router.call('wol/signal', [mac.toUpperCase().replaceAll(':', '-')])
      return json({ sent: true, mac })
    },
  )
}
