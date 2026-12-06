# VPN 화면 API 노트

오프셋은 `/tmp/iptime-probe/raw/main.dart.js` 의 바이트 위치. 확신도: **번들 확인** / **실측**(rpc-read.sh 조회) / **추정**.

## WireGuard (`WireGuard.tsx`)

### 조회
| 메서드 | params | 응답 |
|---|---|---|
| `wg/server/show` | 없음 | `{active, nat, public_key, address, port}` — address 가 `"0.0.0.0"` 이면 미설정(번들 721075 `cUb`) |
| `wg/peer/show` | 없음 | `[{name, public_key, peer_ip, psk, last_handshake?}]` — last_handshake 는 경과 초, 없으면 연결 기록 없음(번들 721325 `cRX`, ko `page.wg_server.sec = {}초 전`) |
| `wg/client/show` | 없음 | `[{id, rule_id, name, active, public_key, server_key, address:"ip/mask", endpoint, keep_alive, psk, last_handshake, tx, rx}]`(번들 4693567) |
| `network/info` | `["extern_addr"]` | `{extern_addr}` — 자동 피어 설정 파일의 Endpoint 호스트(번들 4720510 부근 `EA`) |
| `network/dns/info` | 없음 | `["dns1","dns2"]` — 첫 값을 conf 의 DNS 로(번들 동일) |

허용 IP·피어별 전송량은 `wg/peer/show` 가 주지 않는다. 화면에 넣지 않았다.

### 쓰기
| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `wg/server/set` (켜기/수정) | `{active:true, nat, address?, port}` — address 는 빈 값이면 뺀다 | 4722786 `e.B(0,"active",a6.a); e.B(0,"nat",…); if(d.length!==0) e.p(0,{"address":d}); e.B(0,"port",…)` | 번들 확인 |
| `wg/server/set` (끄기) | `{active:false}` | 4723855 `A.J(["active",!1])` | 번들 확인 |
| `wg/server/clear` | 없음 | 4724123 `j="wg/server/clear"` (params null) | 번들 확인 |
| `wg/peer/add` (자동) | `{name}` → 응답에 `{name, public_key, peer_ip, psk, private_key}` | 4724483 `if(a9) c=A.J(["name",b1.a])`, 응답을 `cRX` 로 읽음(private_key 포함) | 번들 확인 |
| `wg/peer/add` (수동) | `{name, peer_ip, public_key, psk}` | 3303442 `a6O(!1)` | 번들 확인 |
| `wg/peer/change` | `{id:<기존 public_key>, name, peer_ip, public_key, psk}` | 3303442 `if(a) p.p(0,{"id":s.b})` — 번들은 id 와 public_key 에 같은 값을 넣는다. 화면은 편집 시 공개 키를 읽기 전용으로 둬 같은 모양을 보낸다 | 번들 확인 |
| `wg/peer/del` | `["<public_key>", …]` | 4724662 `a0.push(….b)` | 번들 확인 |
| `wg/client/add` | `{name, server_key, address:"ip/mask", endpoint, active, private_key?(빈 값이면 생략), psk, keep_alive}` | 3302512 `a6h(!1)` | 번들 확인 |
| `wg/client/change` (수정) | 위 + `{id, rule_id}`, private_key 는 보내지 않음 | 3302512 `if(a) id, rule_id` / `if(!a&&ay.length) private_key` | 번들 확인 |
| `wg/client/change` (켜기·끄기) | `{id, active}` | 4694999 `A.J(["id",a5.a,"active",!a5.c])` | 번들 확인 |
| `wg/client/del` | `[id, …]` (정수) | 4694735 | 번들 확인 |
| 추가 후 전체 규칙 | `vpncli/filter/set {id:1000+rule_id, vpn_id:rule_id, desc:"<name>_ALL", new_idx:1, src:"", target:""}` — add 응답의 rule_id 가 -1 이 아닐 때 | 4695434 | 번들 확인 |

- 피어 설정 파일(conf)은 공유기가 내려주지 않는다. 기존 UI 는 자동 추가 응답 + 서버 공개 키 + extern_addr + DNS 로 브라우저에서 조립한다(4730344 `a6N`). 화면도 같은 형식으로 만들고 Blob 다운로드·복사를 준다. 기존 UI 의 `AllowedIps = 0.0.0.0/0` 은 표준 표기 `AllowedIPs` 로 썼다(wg-quick 은 대소문자 무시 — **추정**).
- keep_alive 0 의 의미(보내지 않음)는 **추정**. 미설정 응답값은 -1.
- 클라이언트 "설정 가져오기"는 붙여 넣은 conf 텍스트를 화면에서 파싱해 칸만 채운다(API 호출 없음). 기존 UI 가 파일을 어떻게 읽는지는 확인하지 않았다.

## PPTP · L2TP (`PptpL2tp.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `pptp/server/config` 조회 | 없음 → `{run, mppe, mtu, mru}` | fixtures | 실측 |
| `pptp/server/config` 저장 | `{run, mppe, mtu, mru}` | 3293972 PPTPConfig toJson `A.J(["run",…,"mppe",…,"mtu",…,"mru",…])`, 4150954 | 번들 확인 |
| `l2tp/server/config` 저장 | `{run, psk, allow_nopsk, mtu, mru}` (support 는 보내지 않음) | 3297062 L2TPConfig toJson, 4151674 | 번들 확인 |
| `ppp/user/show` | 없음 → `[{id, pw, ip, connected}]` | 모델 `PPPEntry(id, pw, ip, connected)` | 번들 확인(현재 목록 비어 있어 connected 의 실제 타입은 **추정**: null 이 아니면 연결됨) |
| `ppp/user/max` | 없음 → `{account, connection}` | fixtures | 실측 |
| `ppp/user/add` | `{id, pw, ip?}` — 자동 할당이면 ip 생략 | 3298960 PPPConfig toJson `if(s!=null) r.B(0,"ip",s)`, 4140740 | 번들 확인 |
| `ppp/user/set` | `{current:<기존 id>, id, pw, ip}` — 자동이면 ip:null | 3299705 PPPSetConfig toJson, 4140863 | 번들 확인 |
| `ppp/user/del` | `["id", …]` | 4149439 (`h` = 선택 id 문자열 목록) | 번들 확인 |
| `ppp/user/disconnect` | `["id", …]` | 4149304/4150162 — 삭제 전에 연결 중인 계정을 먼저 끊는다 | 번들 확인 |

## VPN 클라이언트 (`Client.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `vpncli/server/list` | 없음 → `[{id, proto:"pptp"\|"l2tp"\|"openvpn"\|"wireguard", server, desc, user, passwd, secret, keep, defgw, mtu, mru}]` | 4112989, 4024272 | 번들 확인 |
| `vpncli/status/list` | 없음 → `[{vpn_id, status:"connecting"\|"connected"\|"disconnected"\|"fail", timestamp, hisaddr, traffic:{tx_bytes, rx_bytes}}]` | 3191187 `UZ` | 번들 확인 |
| `vpncli/server/set` PPTP/L2TP | `{id?(수정), server, proto, desc, user, passwd, keep, defgw, mtu, mru, secret?(l2tp 만)}` | 4114424 | 번들 확인 |
| `vpncli/upload/config` | `{filename, data:<파일 base64>}` | 4025571 `A.J(["filename",b,"data",B.jG.gnB().ci(l)])` (jG = base64) | 번들 확인 |
| `vpncli/server/set` OpenVPN | `{id?, server:"/etc/econf/vpnclient/openvpn/<filename>", proto:"openvpn", desc, user, passwd, keep, defgw}` — 새 파일이 있으면 먼저 업로드 | 4026532 | 번들 확인 |
| `vpncli/server/remove` | `[id, …]` | 4026846, 4114783 | 번들 확인 |
| `vpncli/connect` / `vpncli/disconnect` | `id` (정수 하나) | 4027121 `j=a6.a` | 번들 확인 |
| `vpncli/filter/list` | 없음 → `[{id, vpn_id, src, src_excpt, target, target_excpt, desc, nlock}]` — src 는 ""(전체)·IP·IP/대역·MAC | 3465183 | 번들 확인 |
| `vpncli/filter/set` | `{id?(수정), vpn_id, src, src_excpt, target, target_excpt, desc, nlock, new_idx?}` — 수정 때 new_idx 는 현재 순서+1 을 **문자열**로 | 3291295 `a6i` `A.J(["new_idx",B.l.k(b)])` | 번들 확인. 추가 때 new_idx 를 빼는 것은 **추정**(번들은 폼의 위치 값 dx 가 -1 이 아니면 넣음) |
| `vpncli/filter/remove` | `[id, …]` | 3466402 | 번들 확인 |
| `mudfish/config` | 조회 → `{run, port}`, 저장 `{run}` | 3998472 `A.J(["run",a])` | 번들 확인 |
| `mudfish/status` | 없음 → `"none"\|"updating"\|"failed to update"\|"downloading"\|"failed to download"\|"terminating"\|"ready"` | 3997819 | 번들 확인 |

- `defgw` 라벨("이 VPN 을 기본 게이트웨이로 사용")은 필드 이름을 보고 붙였다. 정확한 동작은 **추정**.
- WireGuard 항목(proto wireguard)은 이 화면 서버 목록에서 빼고 WireGuard 화면에서 관리한다. 규칙의 VPN 고르기에는 넣는다.
