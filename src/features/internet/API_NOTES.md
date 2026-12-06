# API 근거 — 인터넷·내부망 그룹 + routing/Dmz·Nat

번들 = `/tmp/iptime-probe/raw/main.dart.js` 의 바이트 오프셋. 확신도: **번들 확인** / **커뮤니티 확인** / **추정**.
모든 조회는 2026-12-06 `scripts/rpc-read.sh` 로 실측(세션 유효).

## 인터넷 연결 (Wan.tsx)

| 메서드 | 조회 params | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `network/interface/wan1/info` | 없음 | — | fixture | 실측 |
| `network/dns/info` | 없음 | — | fixture (`["1.214.68.2", ...]`) | 실측 |
| `network/interface/wan1/config` | 없음 | 전체 객체 `{"enable":true,"mac":"","type":"dhcp"\|"pppoe"\|"static","dhcp":{allow_private,link_detect,mtu,vendor_class,client_id,client_id_type},"pppoe":{id,password,lcp_period,lcp_limit,mtu},"static":{ip,mask,gateway,mtu}}` | 번들 4672536 `A.ddQ(new A.rm(!0,o,k,new A.pY(...),new A.pZ(...),new A.ox(...)))`, toJson 686709 `["enable",a.a,"mac",a.b,"type",s,"dhcp",a.d,"pppoe",a.e,"static",a.f]`, 타입 맵 `B.pt=[static,dhcp,pppoe,CON_HUB]` | 번들 확인 |
| `network/interface/wan1/suspend` | — | 없음(params 생략) | 번들 4669017 `A.y(B.k,null,"network/interface/wan1/suspend",null,...)` | 번들 확인 |
| `network/interface/wan1/resume` | — | 없음 | 번들 4668547 | 번들 확인 |

- 상태 해석: `status` ∈ `up|down|suspend`, `protocol_status` ∈ `ok|block_by_privateip|block_by_same_network|ppp_auth_fail` (번들 `B.aEd`, `B.aEy`).
- `mac:""` 은 기본(공유기 고유) 주소 사용으로 해석했다(fixture: config mac "" 일 때 info mac == org_mac). **추정**.
- `client_id_type` 은 번들에서 `"string"` 또는 `"mac"` (4672502 부근 `a=p.aC===1?"string":"mac"`). 현재 값은 `""`.
- MTU 상한: dhcp/static 1500, pppoe 1492 (번들이 잘못된 값을 그 값으로 되돌림). 하한은 확인 못 함 — 화면은 1 이상만 검사.
- 번들은 고정 IP 저장 직후 `network/dns/config` 를 `{manual:true, manual_ip:[...], update_dhcpd:true}` 로 함께 보낸다. 이 화면은 DNS 화면으로 안내만 하고 함께 보내지 않는다.
- 허브/AP 모드(`CON_HUB`)는 LAN 설정까지 바꾸는 별도 흐름(번들 `t4`)이라 넣지 않았다. 현재 값이 CON_HUB 이면 안내만 한다.

## 내부 네트워크 (Lan.tsx)

| 메서드 | 조회 | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `network/interface/lan/info` | 없음 | — | fixture | 실측 |
| `network/interface/lan/config` | 없음 | `{"commit":false,"enable":true,"mac":"<기존 mac>","type":"static","static":{"ip","mask","gateway","mtu"}}` | 번들 3934470 `a5.B(0,"commit",!1)…a5.B(0,"static",A.J(["ip",b1,"mask",b4,"gateway",n,"mtu",b2.f]))` | 번들 확인 |
| `dhcpd/config/set` | — | 주소가 바뀌면 DHCP 설정을 새 대역에 맞춰 `dhcpSetParams(cfg, true)` 로 다시 보냄 | 번들 3935034 `if(!a4.Q&&a2&&a4.e!==i)a4.e=i; if(!a4.as&&a1&&a4.f!==j)…; if(!a4.z)A.dnE(a4,j,i); "dhcpd/config/set",a4.a6m(!0)` | 번들 확인 |
| `reboot/now` | — | 없음 | 번들 3935202 이후 `A.cAn()` → 809141 `A.y(B.k,null,"reboot/now",null,...)` | 번들 확인 |

- 저장 순서(번들과 동일): `lan/config`(commit:false) → (필요 시) `dhcpd/config/set` → `reboot/now`. 공유기가 재시작해야 적용된다.
- 기본 대여 범위 계산(`dnE`, 808661): 네트워크+1 ~ 브로드캐스트-1, 공유기 주소가 끝에 걸리면 한 칸 비킴 → `shared.tsx defaultDhcpRange`.
- **고위험 · 실측 미검증**: 실제 쓰기는 한 번도 호출하지 않았다.

## DHCP 서버 (Dhcp.tsx)

| 메서드 | 조회 params | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `dhcpd/config/get` | `"lan"` | — | 실측 | 실측 |
| `dhcpd/status` | `"lan"` | — | 실측 `{ntag,suspended,suspended_reason}` | 실측 |
| `dhcpd/config/set` | — | 켬: `{"ntag":"lan","enable":true,[min_ip,max_ip],[mask],[gateway],[dns:[d1,d2]],"manual_range","manual_mask","manual_gateway","manual_dns","leasetime","dns_suffix"}` / 끔: `{"ntag":"lan","enable":false}` | 번들 3040954 `a6m` (아래), 끔은 3620221 `A.J(["ntag","lan","enable",!1])` | 번들 확인 |
| `dhcpd/reservedaddr/show` | `"lan"` | — | 실측 `[{mac,ip,desc}]` | 실측 |
| `dhcpd/reservedaddr/add` | — | `[{"ntag":"lan","mac":"AA:BB:..","ip":"192.168.0.x","desc":"이름"}]` (desc 는 비어 있으면 뺌) | 번들 3623278 `a7.B(0,"ntag",a3);a7.B(0,"mac",a5.b);a7.B(0,"ip",a5.c);if(a8.length!==0)a7.p(0,A.J(["desc",a8]))` | 번들 확인 |
| `dhcpd/reservedaddr/del` | — | `{"ntag":"lan","mac":["AA:..","BB:.."]}` | 번들 3623820 `k=A.J(["ntag",b.a,"mac",a9])` | 번들 확인 |
| `dhcpd/lease/show` | `"lan"` (params 없이도 같은 결과) | — | 번들 3622023 `"dhcpd/lease/show",n.a`, 실측 | 실측 |

- `a6m(a)`: `ntag`, `enable` 다음 `if(z||Q||as||a) min_ip,max_ip; if(Q||a) mask; if(as||a) gateway; if(at) dns:[r,w]; manual_range, manual_mask, manual_gateway, manual_dns, leasetime, dns_suffix`. 필드 순서는 `aRP`(파서)로 대조.
- 고정 할당 "이름 수정"은 번들이 `add` 를 같은 mac/ip 로 다시 부른다(`kV` switch `case 0: case 1: l="dhcpd/reservedaddr/add"`, case 1 = 수정). 같은 MAC 이 이미 있을 때 덮어쓰는지는 **미검증** — 실측 필요. 화면에서는 수정 시 MAC·IP 를 잠그고 이름만 바꾼다.
- `check_arp`(충돌 시 중단), 자동 할당 주소만 허용 등의 스위치는 번들이 별도 메서드(`wY`, 이 조사에서 메서드명 미확인)로 쓴다 → 화면에 넣지 않음.
- 고정 할당 최대 개수 메서드 없음 → `max` 미표시.

## DNS (Dns.tsx)

| 메서드 | 조회 | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `network/dns/config` | 없음 | `{"manual":bool,"manual_ip":["1.1.1.1","8.8.8.8"],"update_dhcpd":bool}` (빈 칸은 뺌) | toJson 685356 `cJ6(a){return A.J(["manual",a.a,"manual_ip",a.ga3W(),"update_dhcpd",a.c])}`, 사용처 3931527·4672851 | 번들 확인 |

- `update_dhcpd` 의미("DHCP 가 알려 주는 DNS 에도 반영")는 이름에서 짐작한 것 — **추정**. 번들은 WAN 화면에서 true, 허브 모드 LAN 화면에서 false 로 보낸다.
- 기존 UI 는 기본 관리자 계정이면 DNS 변경 전에 관리자 암호 변경을 요구한다(`admin_account_dns`). 이 화면은 그 검사를 하지 않는다.

## IPTV (Iptv.tsx)

| 메서드 | 조회 | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `iptv/mode` | 없음 | — | 실측 `[{name,reboot,port?}]` | 실측 |
| `iptv/config` | 없음 → `"private"` | 모드 이름 문자열 `"public"` | 번들 3918159 `A.y(B.k,null,"iptv/config",o.gbw(o).b,...)` | 번들 확인 |
| `iptv/public/port` | 없음 → `[]` | 선택한 포트 번호 배열 `[1,2]` | 번들 3914431 `"iptv/public/port",o.gfu(o).iJ(0,…).ep(0,…).ed(0)` (선택된 키 목록) | 번들 확인 |

- 순서(번들): 포트가 있는 모드면 `iptv/public/port` 먼저 → `iptv/config`. 새 모드나 이전 모드가 `reboot:true` 이면 번들은 재시작 대기 화면(`A.FH`)만 띄우고 `reboot/now` 를 따로 부르지 않는다 → 공유기가 스스로 재시작한다고 봤다. **추정**.

## DMZ · Twin IP (routing/Dmz.tsx)

| 메서드 | 조회 | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `dmz/config` | 없음 → `{"mode":"off"}` | `{"mode":"off"\|"dmz"\|"twinip","ip":"","mac":"","lease":60}` 전체 | 모델 `Dmz(mode, ip, mac, lease)`, toJson 3047465 `A.J(["mode",r,"ip",s.b,"mac",s.c,"lease",s.d])`, 모드 맵 `B.VX`, 저장 4018095 `"dmz/config",p.c` | 번들 확인 |

- 조회에 없는 필드의 기본값: ip "", mac "", lease 60 (번들 `DW` 의 `new A.rg(B.lJ,"","",60)`). lease 는 60 이상(번들 `invalid_lease`).

## NAT · UPnP (routing/Nat.tsx)

| 메서드 | 조회 | 쓰기 params | 근거 | 확신도 |
|---|---|---|---|---|
| `nat/config` | 없음 → `true` | `true`/`false` | 번들 4020183 `"nat/config",o.gj().t(m,t.X)`, 커뮤니티 `_ref_iptime_manager_api.py:1415` `("nat/config", bool(enable))` | 번들+커뮤니티 확인 |
| `upnp/config` | 없음 → `true` | `true`/`false` | 번들 4456659 `"upnp/config",a`, 커뮤니티 :992 | 번들+커뮤니티 확인 |
| `upnp/relay` | 없음 → `true` | `true`/`false` | 번들 4020855 `"upnp/relay",a`, 커뮤니티 :1403 | 번들+커뮤니티 확인 |
| `conn/info` | 없음 | — | fixture `{max, connections:[{ip,name,tcp,udp,icmp,unknown}]}` (`ip:"CPU"` 행 = 공유기 자신) | 실측 |
| `portforward/get` | 없음 | — (읽기만) | fixture `{user:[...], upnp:[]}` | 실측 |

- `nat/config` 변경 뒤 번들은 재시작 대기(`A.FH`) 후 페이지를 다시 연다. 문구 `nat_config_reboot_msg`("변경하면 공유기를 재시작해야 합니다") 기준으로 공유기가 스스로 재시작한다고 봤다. **추정**.
- `upnp` 배열 항목 모양은 실측 시 비어 있어 **미확인**. `user` 항목과 같다고 보고(name, protocol, target, src{start,end}, dst{start,end}) 방어적으로 그린다.
- 릴레이 도움말 문구("포트포워드 규칙을 UPnP 로 상위 장비에 전달")는 이름에서 짐작한 것 — **추정**.
