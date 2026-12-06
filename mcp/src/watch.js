const OFFLINE = /^(0|false|no|off|down|missing|not_connected|disconnected|offline|fail|error)$/i

function nodeOnline(a) {
  if (a['apcp-status'] && String(a['apcp-status']).toUpperCase() !== 'OK') return false
  return !OFFLINE.test(String(a.status ?? '').replace(/[- ]/g, '_')) && !OFFLINE.test(String(a.connection ?? '').replace(/[- ]/g, '_'))
}

/** WAN 링크와 메시 노드 상태를 주기적으로 읽어, 바뀐 순간을 이벤트로 남긴다. */
export class LinkWatcher {
  constructor(router, events, { intervalMs = 60_000 } = {}) {
    this.router = router
    this.events = events
    this.intervalMs = intervalMs
    this.wan = null
    this.nodes = new Map()
  }

  async sample() {
    const [wan, mesh] = await Promise.all([
      this.router.call('network/interface/wan1/info').catch(() => null),
      this.router.call('easymesh/show/agent').catch(() => null),
    ])
    if (wan) {
      const up = !!wan.link && wan.status === 'up'
      if (this.wan !== null && up !== this.wan) await this.events.add({ type: up ? 'wan_up' : 'wan_down', ip: wan.ip || null })
      this.wan = up
    }
    for (const a of mesh?.agent ?? []) {
      const mac = String(a.mac).toUpperCase()
      const on = nodeOnline(a)
      const prev = this.nodes.get(mac)
      if (prev !== undefined && prev !== on) await this.events.add({ type: on ? 'node_up' : 'node_down', mac, name: a.nickname || a.product_name || mac })
      this.nodes.set(mac, on)
    }
  }

  start() {
    const tick = () => this.sample().catch(() => {})
    tick()
    setInterval(tick, this.intervalMs).unref()
  }
}
