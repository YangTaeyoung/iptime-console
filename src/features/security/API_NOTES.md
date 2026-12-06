# security — API 근거 (Firewall · Url · Access · GeoIp · Dos)

번들 = `/tmp/iptime-probe/raw/main.dart.js`, 숫자는 바이트 오프셋. 확신도: **번들 확인** / **커뮤니티 확인** / **추정** / **미확인**.

## 방화벽 (Firewall.tsx = net·band, Url.tsx = url)

`firewall/get` 하나가 세 종류(`type`)를 모두 준다: `net`(인터넷 사용 제한), `url`(사이트 접속 제한), `band`(WiFi 사용 차단). 파서 `cSE` 660359, toJson `a6S` 3076054.

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `firewall/get` | 없음 → 규칙 배열 | 3701664 | 번들 확인 |
| `firewall/max` | 없음 → `{wifi:50, internet:500}` | fixtures | 라이브 |
| `firewall/add` | `a6S(null)` — 아래 모양 | 3707175 `l="firewall/add"; k=b9.axL()` | 번들 확인 |
| `firewall/set` (수정·켜기) | `a6S(current)` = 아래 모양 + `current: 원래이름` | 3707216 `k=b5?b9.a6S(a3.a):A.J(["current",a3.a,"active",!1])` | 번들 확인 |
| `firewall/set` (끄기) | `{current, active:false}` | 같은 곳 | 번들 확인 |
| `firewall/del` | `[규칙 이름, ...]` | 3707322 `a7.push(a8.h(a6,b5[a9]).a)` | 번들 확인 |

규칙 모양(`a6S`):
```json
{
  "name": "...", "type": "net|url|band", "active": true, "priority": 1, "current": "원래이름(수정 때만)",
  "policy": "drop|accept",                                   // net·url
  "filter": {                                                 // net·url
    "protocol": { "type": "tcp|udp|icmp|gre|tcpudp", "port": {"start": 80, "end": 90} },  // net 만, 모든 프로토콜이면 {}
    "internal": { "ip": {"start": "...", "end": "..."} } | { "mac": "..." } | {},
    "external": { "ip": {"start": "...", "end": "..."} } | {}                              // net 만
  },
  "direction": { "inbound": false, "outbound": true },      // net 만
  "url": "youtube.com",                                     // url 만 (문자열 하나)
  "band": "all",                                            // band 만
  "timer": { "wday": ["Sun",...,"Sat"], "hours": {"start": "HH:MM", "end": "HH:MM"} }     // 매주
         | { "repeat": "monthly", "mday": [1, 15], "hours": {...} }                       // 매월
         | { "repeat": "once", "start": "...", "end": "..." }                             // 한 번
}
```
- 요일 이름 `B.bE=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]` (5660503). 모든 요일이 켜졌거나 모두 꺼지면 7개 전부를 보낸다(번들 그대로).
- 시간이 없으면 번들은 `"00:00"`/`"00:00"` 을 채운다. 화면의 "하루 종일" 은 이 값을 보낸다 — 00:00~00:00 이 하루 종일로 동작하는지는 **추정**.
- `once` 의 start/end 는 번들이 `DateTime.toIso8601String()` 에서 밀리초를 지운 값(3724900). UTC 여부 **미확인** → 화면은 기존 `once` 규칙의 값을 그대로 보존만 하고 새로 만들지 않는다.
- 매월 "말일" 값 인코딩 **미확인** → 화면은 1~31일만 고르게 한다.
- `band` 규칙: 대상·band 값 목록(`p3`)을 확인하지 못해 새로 만들기는 넣지 않았다(기존 규칙 켜기/끄기·시간 수정·삭제만). **미확인**.
- 번들 수정 경로는 `active=false` 로 저장하면 `{current, active:false}` 만 보낸다(다른 수정 사항 버려짐). 화면도 같게 동작하고 폼에 안내한다.
- 순서 변경 `{name, priority, current}`(3707554) 은 넣지 않았다.

## 사이트 차단 (Url.tsx)

- **`url/config` 는 사이트 차단이 아니다.** 번들 4620440 에서 `url/config` 는 `nas/user/show {"service":"url"}`, `usb/service/status ["url"]` 과 함께 불리는 **USB "URL 서비스"**(`page.usb_service.url_service`) 설정이다(`UrlConfig(enable, port, auth)`). 그래서 이 화면에 넣지 않았다 → USB 그룹(Services) 담당.
- 사이트 차단 = 방화벽 `type:"url"` 규칙(위 표). 화면 첫 섹션.
- `urlredir/*` 는 "공지/광고 자동 연결"(`page.advertise.*`) 이다. 같은 화면 아래 섹션에 넣었다.

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `urlredir/config` 저장 | `{enable, url, autoconfirm, cycle, whitelist, btnmsg, usermsg, allowmsg, fontsize}` 전체 | 3455363 `o.ann(m,n).S()`, `URLRedirConfig.S()` | 번들 확인 |
| `urlredir/freedevice/show` | 없음 → `[{ip:{start,end}, desc}]` | `FreeDevice(ip: IPRange, desc)` | 번들 확인 |
| `urlredir/freedevice/add` | `{ip:{start,end}, desc}` (끝이 비면 end=start) | 3440414 `l=o.ant(i.ch,new A.K5(n,l)); l.S()`, `uP.S()` = `{ip, desc}`, `K5.S()` = `{start,end}` | 번들 확인 |
| `urlredir/freedevice/del` | `[{ip:{start,end}, desc}, ...]` | 3453435 `A.I(new A.a_(j,new A.bLo()))`, `bLo` = `a.S()` | 번들 확인 |

- fixtures 의 `urlredir/config` 조회에는 whitelist/btnmsg/usermsg/allowmsg 키가 없다. 화면은 없으면 `null` 로 보낸다(번들 S() 와 같음). `fontsize` 는 값 의미를 몰라 편집하지 않고 그대로 보낸다.

## 관리 접근 제한 (Access.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `acl/config` 조회 | 없음 → `[{ntag:"lan"\|"wan1", open:{flag,port}, filter:{flag, whitelist:{max, rules}}}]` | 3352830 | 번들 확인 |
| `acl/config` 필터 켜기/끄기 | `{ntag, filter:{flag}[, let_me_in:"자동 항목"]}` | 3391931·3393251 `A.J(["ntag",..,"filter",A.J(["flag",a])])`, `k.B(0,"let_me_in",A.d("page.acl.auto_add"))` | 번들 확인 |
| `acl/config` 원격 관리 포트 | `{ntag:"wan1", open:{flag, port}}` | `_ref_iptime_manager_api.py:941` | 커뮤니티 확인 |
| `acl/whitelist/add` | `{ntag, desc, sip[, eip]}` 또는 `{ntag, desc, hostname}` | ~3409600 `A.J(["ntag",o.b,"desc",..]); n.B(0,"sip",..); eip; else hostname` | 번들 확인 |
| `acl/whitelist/del` | `{ntag, rules:[{hostname} \| {sip[, eip]}]}` | 3386788, 원소는 `aLv` (3387164) | 번들 확인 |

- whitelist 원소 필드는 `IPRangeRule(hostname, sip, eip, desc, static)` 로 **추정**(조회 실측은 빈 목록).
- `let_me_in` 값은 번들이 `"자동 항목"`(로케일 문자열)을 그대로 넣는다. 화면은 이 콘솔 주소(session/info.ip)가 목록에 없을 때 켜기 대화상자에서 기본으로 싣는다. 번들의 조건(`o.a.e===B.eX`, 세션 위치 비교)은 정확히 **미확인** → 화면은 `session/info.location === "lan"` 이면 LAN 필터에 적용.
- 허용 항목을 지워 이 콘솔 주소가 목록에서 빠지게 되면(필터 켜진 상태) 화면이 요청 전에 거부한다.
- LAN 쪽 `open`(포트 80)은 바꾸지 않는다(읽기 전용 표시).

## 국가별 차단 (GeoIp.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `geoip/get` | 없음 → `{enable, policy:"drop"\|"accept", drop_list:[{name,code}], accept_list:[...]}` | `bFM` 664685, `B.uY` = drop/accept | 번들 확인 |
| 모드 바꾸기(차단/허용) | `geoip/policy/set {policy, code:[]}` → `geoip/enable true` | ~3825224~3825752 | 번들 확인 |
| 모드 끄기 | `geoip/enable false` | 같은 함수. 번들은 그 앞에 `policy/set` 도 보내지만 끌 때의 policy 값이 **미확인**이라 생략 | 추정 |
| 나라 추가 | `geoip/policy/set {policy, code:[새로 고른 코드들]}` | 3813602 `A.cJa(new A.QD(d.a.f,h))`, 추가 대화상자 후보는 기존 목록을 뺀 나라(3806151 `J.eP(p,new A.cgH(l))`) | 번들 확인 |
| 나라 빼기 | `geoip/policy/remove {policy, code:[...]}` → `geoip/enable <현재 enable>` | 3827453, 3827572 | 번들 확인 |
| `geoip/white/list` | 없음 → `[{id, hostname?, sip?, eip?, desc}]` | `GeoIPWhite` | 번들 확인 |
| `geoip/white/set` | 추가 `{sip, eip, desc}`/`{hostname, desc}`, 수정은 `id` 포함. null 키는 뺀다 | 3813044, `ddM` 665037 | 번들 확인 |
| `geoip/white/remove` | `[id, ...]` (정수 배열) | 3829047 (`i` = `t.t` int 리스트, `gcp` = id) | 번들 확인 |
| `geoip/country/list` | 없음 → `[{name, code}]` (DB 없으면 빈 배열) | 3830257 | 번들 확인 |
| `geoip/blocked/pcount` | 없음 → `{list:[{code,pcount}], total}` | `cUk` | 번들 확인 |
| `geoip/db/download` 상태 | `{mode:"status"}` → bool(내려받는 중) | 3830606, 결과를 그대로 bool 상태에 넣음(`bVu`) | 번들 확인(결과 모양은 추정) |
| `geoip/db/download` 실행 | `{mode:"update"}` | 3835405 | 번들 확인 |

- 번들은 공인 IP 로 접속 중이고 화이트리스트에 없으면 모드 변경 시 자기 IP 를 `{sip:ip, eip:ip, desc:ip+"_AUTO"}` 로 추가한다. 이 콘솔은 LAN 접속이라 넣지 않았다.

## 공격 방어 (Dos.tsx)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `dos/config` 조회 | 없음 | fixtures | 라이브 |
| `dos/config` 저장 | 바뀐 최상위 키만: `{"csrf":{run, whitelist:[호스트]}}`, `{"arp_virus":{run, pps}}`, `{"syn_flood":bool}` … | 3389746·3390347·3393923·3396534~3398633 (키 하나씩 보냄), `Csrf.S()`·`ArpVirus.S()` | 번들 확인 |

- 번들은 키 하나씩 따로 보낸다. 화면은 한 번 저장에 바뀐 키 여러 개를 한 객체로 보낼 수 있다 — 여러 키 동시 수용은 **추정**(부분 객체 수용은 번들 확인).
- CSRF 호스트 최대 3개(`page.acl.csrf_notice_1`), ARP pps 1~5(`page.acl.msg.valid`).
