<p align="center">
  <img src="docs/images/banner.svg" alt="iptime-console" width="100%">
</p>

<p align="center">
  <a href="https://github.com/YangTaeyoung/iptime-console/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/YangTaeyoung/iptime-console/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-f2c94c"></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="MCP" src="https://img.shields.io/badge/MCP-Streamable%20HTTP-111?logo=anthropic&logoColor=white">
</p>

<p align="center">
  <a href="README.md">한국어</a> · <b>English</b>
</p>

A modern admin console for ipTIME routers (tested on the AX3000M, firmware 16.x). It talks to the same JSON-RPC API (`/cgi/service.cgi`) as the stock web UI and reorganizes every setting. The UI itself is in Korean. A bundled MCP server records usage, throughput, and internet quality, and lets AI agents query the router.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/dashboard-light.jpg">
  <img alt="Monitoring dashboard" src="docs/images/dashboard-dark.jpg">
</picture>

<sub>Device names, MAC addresses, and the public IP in the screenshot are replaced with sample values.</sub>

> [!NOTE]
> This is not an official product and is not affiliated with ipTIME or EFM Networks. Other models or firmware versions may lack some methods or return different shapes.

## Features

| | |
|---|---|
| **📈 Monitoring** | Internet and mesh status, live traffic (log scale; wired, 5 GHz, 2.4 GHz, 6 GHz), today's top devices, port status, recent events |
| **📊 Statistics** | Internet usage by day and device, internet quality history (latency and outages), connection history |
| **💻 Devices** | Aliases, vendor lookup (IEEE OUI), new-device alerts, per-device detail, Wake-on-LAN |
| **🌐 Network** | WAN, LAN, DHCP, wireless and mesh, port forwarding, DMZ, NAT, routing |
| **🛡️ Security & VPN** | Firewall, geo-blocking, MAC and URL filtering, WireGuard / PPTP / L2TP servers, VPN client |
| **🗂️ USB & services** | File sharing (Samba, FTP), media server, printer, torrent, DDNS, QoS |
| **⚙️ System** | Firmware, config backup, system log, admin access, automatic daily config backup |
| **✨ Quality of life** | ⌘K search, Wi-Fi QR code, simplified family view, light and dark themes, auto-login |
| **🤖 AI agents (MCP)** | An MCP server so Claude Code, Codex, Gemini CLI, Cursor, and others can read router state and send WOL packets |

## Architecture

```mermaid
flowchart LR
  B[Browser] --> C[Caddy<br/>static UI + proxy]
  A[AI agent] -->|/mcp · Bearer token| C
  C -->|/cgi · /captcha · /ui| R[(ipTIME router<br/>192.168.0.1)]
  C -->|/mcp · /mcp-admin| M[mcp server<br/>Node]
  M -->|reads as admin| R
  M --- D[(usage · quality · backups<br/>JSON files)]
```

- **UI** (`src/`): Vite + React + TypeScript. The browser uses the router's own session cookie (`efm_session_id`), so the UI and `/cgi` must share an **origin**. Caddy serves both from one address.
- **mcp server** (`mcp/`): polls the router to record usage, live throughput, internet quality, and events, and backs up the config once a day. It serves the MCP endpoint (`/mcp`) and an admin API for the UI (`/mcp-admin/*`). The UI's settings pages work without it.

The router effectively handles one request at a time. The server sends router calls one by one, and Caddy caps router connections at three. Heavy queries such as connection history go through the server, which caches the results.

## Quick start

On a machine on the same network as the router:

```sh
git clone https://github.com/YangTaeyoung/iptime-console.git
cd iptime-console
npm install
npm run dev          # http://localhost:5181
```

Log in with the router's admin account. The dev server proxies `/cgi` to `IPTIME_TARGET` (default `http://192.168.0.1`) and `/mcp*` to `MCP_TARGET` (default `http://localhost:8799`).

<details>
<summary><b>Run the mcp server too</b></summary>

```sh
cd mcp
npm install
node scripts/build-oui.mjs        # vendor table (optional)
PORT=8799 ROUTER_ID=admin ROUTER_PW=... DATA_DIR=./.data PUBLIC_ORIGIN=http://localhost:5181 node src/server.js
```

</details>

## Deploy (Docker Compose)

The Caddyfile and compose file in `deploy/` expect this layout:

```
<deploy dir>/
├── Caddyfile          # deploy/Caddyfile
├── compose.yml        # deploy/compose.yml
├── mcp.env            # copy of deploy/mcp.env.example, filled in
├── site/              # contents of dist/ from npm run build
└── mcp/               # this repo's mcp/ (without node_modules)
```

```sh
npm run build
# copy files as above, then in the deploy dir
docker compose up -d --build
```

Caddy listens on `127.0.0.1:14440`. Run it on a machine inside the router's LAN.

> [!WARNING]
> To reach it from outside, point a tunnel (e.g. Cloudflare Tunnel) at this port and **always put access control (e.g. Cloudflare Access) in front.** This UI holds router admin privileges.

**Auto-login** stores only a random token (HttpOnly cookie) in the browser. When there is no session, the mcp server logs in to the router with the admin account from `mcp.env` and hands the session cookie back. With `ACCESS_TEAM` and `ACCESS_AUD` set, the server verifies the Cloudflare Access JWT itself; without them, auto-login works only from `http://localhost` origins.

## AI agents (MCP)

In the UI, go to **부가 기능 → AI 에이전트 연결** (Extras → Connect AI agents) to issue a per-agent token and copy a setup command for Claude, ChatGPT, Claude Code, Codex, Gemini CLI, Copilot CLI, opencode, Goose, Kiro, Devin CLI, Cursor, VS Code, Windsurf, Zed, or Antigravity.

```sh
claude mcp add --transport http --scope user iptime https://router.example.com/mcp \
  --header "Authorization: Bearer <token>"
```

Tools: `router_status`, `list_devices`, `get_traffic`, `usage_stats`, `internet_quality`, `get_mesh`, `recent_events`, `recent_alerts`, `list_dhcp`, `list_port_forwards`, `list_wol_targets`, `wake_device`.

`/mcp` authenticates with the token, so if you use Cloudflare Access, add a bypass policy for this path only.

## Contributing

Bug reports, ideas, and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report security issues as described in [SECURITY.md](SECURITY.md).

## Credits

- Agent logos: [`@lobehub/icons-static-svg`](https://github.com/lobehub/lobe-icons) (MIT)
- WireGuard, OpenVPN, Transmission, DLNA logos: [Simple Icons](https://simpleicons.org/) (CC0)
- Samba logo: Wikimedia Commons
- Vendor table: generated from the IEEE MA-L public listing by `mcp/scripts/build-oui.mjs`

All trademarks belong to their respective owners.

## License

[MIT](LICENSE) © YangTaeyoung
