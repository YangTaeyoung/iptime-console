# routing — API 근거 (PortForward · Routes · Macvlan · Ports)

번들 = `/tmp/iptime-probe/raw/main.dart.js`, 숫자는 바이트 오프셋. 확신도: **번들 확인** / **커뮤니티 확인** / **추정** / **미확인**.

## 포트포워드 (PortForward.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `portforward/get` | 없음 → `{user:[...], upnp:[...]}`. `"user"`·`"upnp"` 문자열을 주면 해당 배열만 온다(라이브 확인) | 4078657 `A.y(B.k,null,"portforward/get",a.b,...)` | 번들 확인 + 라이브 |
| `portforward/max` | 없음 → 숫자(4000) | 4079859 | 번들 확인 |
| `portforward/config` | 조회 없음 → `{enable}`. 저장 `{"enable": bool}` | 4087441 `A.J(["enable",a])`, 커뮤니티 `_ref_iptime_manager_api.py:1360` | 번들 확인 |
| `portforward/add` | `{name, active, protocol, target, src:{start[,end]}, dst:{start[,end]}[, priority]}` | 3203799 `a6A` (모델 `lv` toJson), 4081771 | 번들 확인 |
| `portforward/set` | `{current: 원래이름[, name: 새이름], active, ...add 와 같은 나머지}` | 3203799 `if(a){o.B(0,"current",b); if(s.length!==0) name}` | 번들 확인 |
| `portforward/del` | `{type:"user"\|"upnp", list:[규칙 이름, ...]}` | 4080939 `A.J(["type",a.b,"list",g])`, g 는 `J.x(d,m).c` = 모델 `lv.c` = name (파서 `cHR` 695084) | 번들 확인 |

- 규칙 모델 `lv`(파서 `cHR` 695084): a=active, b=fixed, c=name, d=target, e/f=src.start/end, r/w=dst.start/end, x=protocol(tcp/udp/tcpudp/gre), y=priority.
- toJson 규칙: `active=false` 면 protocol/target/src/dst 를 **싣지 않는다**(번들 그대로 따름). `gre` 면 src/dst 를 싣지 않는다. `end` 는 0 보다 클 때만. `priority` 는 0 보다 클 때만.
- 켜기/끄기 토글은 같은 `portforward/set` 으로 보낸다(끌 때는 `{current, active:false[, priority]}`).
- `fixed:true` 규칙은 번들이 선택에서 뺀다(`dm` 의 `!q.ch&&!q.b`). 화면은 삭제 요청 전에 거부한다.
- 내부 포트를 비우면 화면이 외부 포트 시작값을 `dst.start` 로 채운다(화면 편의, 번들은 입력값을 그대로 보냄).
- 순서 변경 `{current, priority}`(번들 `axh`) 는 화면에 넣지 않았다.

## 정적 경로 (Routes.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `route/static/show` / `max` | 없음 | 4206500 | 번들 확인 |
| `route/static/add` | `{target:"a.b.c.d/n", gateway}` | ~4204300 `A.J(["target",o+"/"+m,"gateway",a4.r])` | 번들 확인 |
| `route/static/set` | `{current: 원래 target 문자열, target, gateway}` | 4204779 직전 `A.J(["current",o,"target",...,"gateway",...])` | 번들 확인 |
| `route/static/del` | `["a.b.c.d/n", ...]` (target 문자열 배열, 객체 아님) | 4205037 `h.push(o.gN(o).c)` → `l_.c` = target 원문 (파서 `cSA`) | 번들 확인 |

- 항목 모델(파서 `cSA`): `{target:"ip/prefix", gateway, active?}`. 호스트 경로는 `/32`.
- 오류 -31996 + data `"duplicated"` = 같은 target 존재.

## 가상 MAC / WAN용 MACVLAN (Macvlan.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `macvlan/get` | 없음 → `{max, rules:[{mac, desc, agentName?, bandList?}]}` | 3972367, 모델 `MACVLANItem` | 번들 확인 |
| `macvlan/add` | `{mac, desc, agentName:null, bandList:null}` (한 번에 하나) | 3976035 `"macvlan/add",h.z.S()`, `ro.S()` 3154684 `A.J(["mac",..,"desc",..,"agentName",..,"bandList",..])`, 새 항목은 `new A.ro("","",null,null)` | 번들 확인 |
| `macvlan/del` | `[mac, ...]` | 3988099 `"macvlan/del",e` (e = `m.a` mac 문자열 배열) | 번들 확인 |
| 수정 | `macvlan/del [원래mac]` 후 `macvlan/add` | 3975929 → 3976035 순서 | 번들 확인 |

- MAC 형식: 화면은 `AA:BB:CC:DD:EE:FF`(접속 기기 목록과 같은 형식)로 보낸다. 번들은 기기 목록에서 고르면 원문을, 직접 입력하면 입력값을 보낸다 — 대시(-) 형식 요구 여부는 **미확인**.
- 번들은 등록 MAC 이 `session/info.mac` 과 같으면 `page.macvlan.session_warning`(설정 후 공유기 접속 불가)을 띄운다. 화면은 체크박스 동의를 받아야 저장한다.
- 번들은 `iptv/config` 값이 어떤 모드(`B.Ai`)일 때 기능을 막는다 — 어느 모드인지 **미확인**. 화면은 off/private 이 아닐 때 안내만 띄운다.

## 포트 설정 (Ports.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `port/link/info`·`config`·`status`·`stat/get` | 없음 | fixtures | 라이브 |
| `port/link/config` 저장 | `[{type:"wan"\|"lan", port, link}]` (배열, 포트 하나) | 4057902 `A.a([A.das(l)])`, `PortLinkConfig.S()` `A.J(["type",r,"port",..,"link",s])` | 번들 확인 |
| `port/stat/clear` | 없음 | 4067882 | 번들 확인 |
| `switch/mirror/config` | 조회 없음 → bool. 저장 params = `true`/`false` 그대로 | 4362855 `"switch/mirror/config",a` | 번들 확인 |
| `switch/mirror/port` | 없음 → 숫자(LAN 번호) | 4359759 | 번들 확인 |

- link 값(`B.mR`): `auto`, `off`, `10h 10f 100h 100f 500h 500f 1000f 2500f 5000f 10000f`. 화면은 `port/link/info.supported` 만 수동 선택지로 보인다.
- 번들은 현재 세션이 붙은 포트를 끌 때 `page.port_setup.warning_msg` 를 띄운다. 화면은 모든 포트 변경에 확인 대화상자를 거친다.
- `port/role`·`switch/trunk/*`·`switch/jumbo_frame/*` 는 미지원(api/has false)이라 넣지 않았다.
