# iptime-console

ipTIME 공유기(AX3000M 펌웨어 16.x 기준)를 위한 새 관리 화면입니다. 공유기 기본 관리 화면이 쓰는 JSON-RPC(`/cgi/service.cgi`)를 그대로 불러, 모든 설정을 한국어로 다시 정리했습니다.

A modern, Korean-language admin console for ipTIME routers, built on the router's own JSON-RPC API.

- **한눈에 보는 모니터링**: 인터넷·메시 상태, 실시간 트래픽 스코프, 오늘 많이 쓴 기기, 최근 이벤트
- **전체 설정**: 인터넷·내부망·DHCP, 무선·메시, 포트포워드·DMZ·NAT, 방화벽·국가별 차단, WireGuard·PPTP·L2TP·VPN 클라이언트, QoS, USB 파일 공유·미디어·프린터, DDNS, WOL, 펌웨어·백업·로그
- **기기 관리**: 별명, 제조사 추정, 새 기기 알림, 기기 상세(사용량·신호·바로 가기)
- **통계**: 날짜·기기별 인터넷 사용량, 인터넷 품질(응답 시간·끊김) 기록, 연결 이력
- **편의**: ⌘K 검색, 와이파이 QR, 가족용 간단 화면, 밝은·어두운 테마, 자동 로그인
- **AI 에이전트 연결 (MCP)**: Claude Code·Codex·Gemini CLI 등에서 공유기 상태를 읽고 WOL 을 보낼 수 있는 MCP 서버

> 공식 제품이 아닙니다. ipTIME 및 EFM Networks 와 관계가 없습니다. 다른 모델·펌웨어에서는 일부 메서드가 없거나 모양이 다를 수 있습니다.

## 구성

```
브라우저 ──► Caddy (정적 화면 + 프록시) ─┬─ /cgi, /captcha, /ui ──► 공유기 192.168.0.1
                                        └─ /mcp, /mcp-admin    ──► mcp 서버 (Node)
                                                                    └─► 공유기 (관리자 계정으로 읽기)
```

- **화면** (`src/`): Vite + React + TypeScript. 브라우저가 공유기 세션 쿠키(`efm_session_id`)를 그대로 쓰므로, 화면과 `/cgi` 가 **같은 출처**여야 합니다. 그래서 Caddy 가 둘을 한 주소로 묶습니다.
- **mcp 서버** (`mcp/`): 공유기 관리자 계정으로 상태를 주기적으로 읽어 사용량·실시간 처리량·인터넷 품질·이벤트를 기록하고, 하루 한 번 설정을 백업합니다. MCP 엔드포인트(`/mcp`)와 화면용 관리 API(`/mcp-admin/*`)를 함께 엽니다. 없어도 화면의 기본 설정 기능은 동작합니다.

공유기는 요청을 사실상 하나씩 처리합니다. 서버는 공유기 호출을 한 번에 하나씩 보내고, Caddy 는 공유기로 가는 연결을 3개로 묶어 둡니다. 연결 이력처럼 무거운 조회는 서버가 대신 보내고 결과를 잠시 저장합니다.

## 개발

```sh
npm install
npm run dev          # http://localhost:5181
```

개발 서버는 `/cgi` 를 `IPTIME_TARGET`(기본 `http://192.168.0.1`)으로, `/mcp*` 를 `MCP_TARGET`(기본 `http://localhost:8799`)으로 넘깁니다. 공유기와 같은 네트워크에서 실행하고, 화면에서 공유기 관리자로 로그인하면 됩니다.

mcp 서버를 같이 띄우려면:

```sh
cd mcp
npm install
node scripts/build-oui.mjs        # 기기 제조사 표 (선택)
PORT=8799 ROUTER_ID=admin ROUTER_PW=... DATA_DIR=./.data PUBLIC_ORIGIN=http://localhost:5181 node src/server.js
```

`.env.local` 에 둘 수 있는 값:

| 이름 | 쓰임 |
|---|---|
| `IPTIME_TARGET` | 개발 서버가 `/cgi` 를 넘길 공유기 주소 |
| `MCP_TARGET` | 개발 서버가 `/mcp*` 를 넘길 mcp 서버 주소 |
| `VITE_CONSOLE_HOST` | 화면 안내 문구에 쓰는, 콘솔을 띄운 서버의 이름 (기본 "콘솔 서버") |

## 배포 (Docker Compose)

`deploy/` 의 Caddyfile 과 compose 파일은 다음 폴더 구성을 가정합니다.

```
<배포 폴더>/
├── Caddyfile          # deploy/Caddyfile
├── compose.yml        # deploy/compose.yml
├── mcp.env            # deploy/mcp.env.example 을 복사해 채움
├── site/              # npm run build 결과(dist/) 내용
└── mcp/               # 이 저장소의 mcp/ (node_modules 제외)
```

```sh
npm run build
# 위 구성대로 복사한 뒤 배포 폴더에서
docker compose up -d --build
```

Caddy 는 `127.0.0.1:14440` 에서 듣습니다. 공유기와 같은 내부망의 기기에서 실행하세요. 바깥에서 쓰려면 Cloudflare Tunnel 같은 터널을 이 포트에 연결하고, **반드시 접근 제어(Cloudflare Access 등)를 앞에 두세요.** 이 화면은 공유기 관리자 권한을 다룹니다.

### 자동 로그인

로그인 화면의 "자동 로그인"을 켜면 그 브라우저에 무작위 토큰(HttpOnly 쿠키)만 남고, 세션이 없을 때 mcp 서버가 `mcp.env` 의 관리자 계정으로 공유기에 대신 로그인해 세션 쿠키를 넣어 줍니다. 비밀번호는 브라우저에 저장되지 않습니다.

- `ACCESS_TEAM`·`ACCESS_AUD` 를 설정하면 서버가 Cloudflare Access JWT 를 직접 검증하고, 토큰을 등록한 Access 이메일과 같은지 확인합니다.
- 설정하지 않으면 `http://localhost` 출처에서만 동작합니다.
- 30일 동안 쓰지 않거나 그 브라우저에서 로그아웃하면 풀리고, 시스템 → 관리 접속 화면에서 해제할 수 있습니다.

### MCP

화면의 **부가 기능 → AI 에이전트 연결** 에서 에이전트별 토큰을 발급하고 설정 명령을 복사할 수 있습니다. 예:

```sh
claude mcp add --transport http --scope user iptime https://router.example.com/mcp --header "Authorization: Bearer <토큰>"
```

`/mcp` 는 토큰으로 인증하므로, Cloudflare Access 를 쓴다면 이 경로만 우회(bypass) 정책을 두세요.

## 기타

- `scripts/rpc-read.sh <method> [params]` — 개발 프록시를 거쳐 공유기 **조회** 메서드만 호출합니다(쓰기로 보이는 메서드는 거부).
- `src/features/*/API_NOTES.md` — 기본 관리 화면에서 확인한 RPC 메서드와 파라미터 메모입니다. "추정"·"미확인" 표시가 붙은 항목은 확인되지 않은 내용입니다.
- 에이전트 로고는 [`@lobehub/icons-static-svg`](https://github.com/lobehub/lobe-icons)(MIT), WireGuard·OpenVPN·Transmission·DLNA 로고는 [Simple Icons](https://simpleicons.org/)(CC0), Samba 로고는 Wikimedia Commons 에서 가져왔습니다. 각 로고의 상표권은 해당 소유자에게 있습니다.
- 기기 제조사 표는 IEEE MA-L 공개 목록에서 `mcp/scripts/build-oui.mjs` 로 만듭니다.

## 라이선스

[MIT](LICENSE)
