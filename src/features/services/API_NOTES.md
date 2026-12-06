# services — API 노트

번들 오프셋은 `/tmp/iptime-probe/raw/main.dart.js` 의 바이트 오프셋(grep -b 기준).
확신도: **번들 확인** = 기존 UI 코드에서 params 를 만드는 줄을 직접 봄, **실측** = scripts/rpc-read.sh 로 확인, **추정** = 근거 부족.

## DDNS (`Ddns.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `ddns/config` (조회) | 없음 → 전체 `[{type, host, id, wanname}]`. 문자열 `"iptime"`/`"ipdisk_router"` 를 주면 그 종류만 | 3596601 `A.y(B.k,null,"ddns/config","iptime",…)`, fixtures/ddns_config.json, 실측(`"iptime"`) | 번들 확인 + 실측 |
| `ddns/status/get` | 호스트 FQDN 문자열 `"myhome.iptime.org"` → `{host, ip, last_updated, next_update, remaintime, status}` | 3598988 `"ddns/status/get",p.db+".iptime.org"`; 실측 | 번들 확인 + 실측 |
| `ddns/config/add` | `{"type":"iptime","host":"myhome.iptime.org","id":"me@example.com"}` (`wanname` 은 값이 있을 때만) | 3599735 `"ddns/config/add",p.cx.S()`; DDNSConfig.S() 3038249 `q.B(0,"type",…)"host""id"; if(s!=null)"wanname"`; 기본값 `new A.pU(B.rC,"","",null)` 765342 | 번들 확인 |
| `ddns/config/del` | 호스트 FQDN 문자열 `"myhome.iptime.org"` | 3597951 `"ddns/config/del",p.db+".iptime.org"`; ipdisk 는 4522836 `p.dx+".ipdisk.co.kr"` | 번들 확인 |
| `ddns/status/clear` → `ddns/update` | clear 는 FQDN 문자열, update 는 params 없음 | 3598733, 3598868 (지금 갱신 흐름: clear → update → status/get) | 번들 확인 |

- status 값: TRYING, SUCCESS, CONN_FAIL, TOO_MANY_OR_FEW, BAD_AUTH, PARAMETER_INVALID, BLOCKED, DNS_ERROR, USER_IS_NOT_A_DONATOR, HOSTNAME_NOT_EXIST, DOMAIN_NOT_SUPPORTED, NOT_YOURS, HOSTNAME_IS_BLOCKED_BY_ABUSE, UNKNOWN_ERROR, NOT_CONFIGURED, REBOOT (번들 enum `A.kj`).
- type 맵 `B.Wc`: iptime / ipdisk / ipdisk_router. 추가 서랍은 iptime, ipdisk_router 만 제공(기존 UI 도 이 둘만 추가함).
- 편집 메서드 없음 → 삭제 후 다시 등록.

## 원격 켜기 WOL (`Wol.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `wol/show` | 없음 → `[{mac, pcname}]` | 4901775; WOLItem 파서 3350148 `new A.v2(s.h(a,"mac"),s.h(a,"pcname"))` | 번들 확인 |
| `wol/add` | `{"mac":"00-11-22-AA-BB-CC","pcname":"거실 PC"}` | 4906174 `"wol/add",l.z.S()`; WOLItem.S() 3349460 `A.J(["mac",…,"pcname",…])`. MAC 은 `A.bJ(o,":","-")` 로 하이픈·대문자로 바꿔 넣음(4906000 부근) | 번들 확인 |
| `wol/del` | MAC 문자열 배열 `["00-11-22-AA-BB-CC"]` (wol/show 가 준 그대로) | 4913737 `"wol/del",h` (h = 선택 항목 `.gcn()` 목록) | 번들 확인 |
| `wol/signal` | MAC 하나를 담은 배열 `["00-11-22-AA-BB-CC"]` | 4912904 `"wol/signal",A.a([b],t.s)` | 번들 확인 |

- 최대 500개(4912904 부근 `J.ab(p.ax)>=500` → exceeded).
- 기존 UI 는 켜기 전에 확인을 묻지만 이 화면은 요청대로 확인 없이 보내고 토스트로 알림.

## 속도 제한 QoS (`Qos.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `qos/config` (조회) | 없음 → `{mode, up:"1Gbps", down:"1Gbps", smart, reboot}` | fixtures/qos_config.json; 파서 `cS9` 697616 | 실측 |
| `qos/config` (저장, 켜기) | `{"mode":true,"smart":false,"up":"500Mbps","down":"1000Mbps"}` | 4167925 부근 `A.J(["mode",g.a,"smart",g.b,"up",""+g.d+"Mbps","down",""+g.c+"Mbps"])` | 번들 확인 |
| `qos/config` (저장, 끄기) | `{"mode":false}` | 4166973 `"qos/config",A.J(["mode",!1])` | 번들 확인 |
| `qos/rule/show` | 없음 → `[{id, priority, property, up, down, sip, eip, bpi, protocol, sport, eport}]` | 4165569; 파서 `daJ` 698400 | 번들 확인 (실측 목록은 비어 있음) |
| `qos/rule/set` (추가) | `{"property":"limit maximum","up":"10Mbps","down":"50Mbps","sip":"192.168.0.20"}` | 4168071; 규칙 직렬화 `awW` 3207953: id 는 수정·우선순위 변경 때만, priority 는 >0 일 때만, `up`/`down` 은 항상 `"<n>Mbps"`, sip 단일 IP / 범위면 `eip`+`bpi` / Twin IP 면 `sip:"twinip"` / 모든 IP 면 sip 생략, protocol 은 all 이 아닐 때만, 모든 포트가 아니면 `sport`(+`eport`) | 번들 확인 |
| `qos/rule/set` (수정) | 위 + `"id":<n>` (원래 priority·범위·포트는 그대로 실어 보냄) | 같은 곳 `if(a===B.a_W||a===B.nc)o.B(0,"id",p.a)` | 번들 확인 |
| `qos/rule/del` | 규칙 id 숫자 배열 `[3, 5]` | 4168165, 4167925 부근 `c.push(a3.gN(a3).a)` | 번들 확인 |
| `diffserv/config` | 조회 `{run, min}`(min 단위 Mbps), 저장 켜기 `{"run":true,"min":80}` / 끄기 `{"run":false}` | 4015712 `"diffserv/config",n?<DiffServ>:A.J(["run",!1])`; DiffServ.S() 3043144 `["run",…,"min",…]`; 단위 표시 `B.aUT="Mbps"` | 번들 확인 |

- `reboot:true` 인 기기는 QoS 설정·규칙 변경 시 재시작함(기존 UI 문구 page.qos.reboot_required). 설정 저장은 확인 대화상자, 규칙 서랍에는 경고 문구만 넣음(CrudList 에 저장 전 확인 훅이 없음).
- property 값: `"limit maximum"` / `"guarantee minimum"` (4192838 선택지).
- 규칙 추가 전 회선 속도(up/down) 가 0 보다 커야 함(기존 UI page.qos.err_msg.all_bandwidth).
- diffserv 는 `api/has "diffserv/config"` 가 true 일 때만 보임(기존 UI 도 같은 확인, 4004299).

## 예약 작업 Routine (`Routine.tsx`, `routineModel.ts`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `routine/get` | 없음 → RoutineConfig 배열 | 4220511; 파서 `cUw` 701946 | 번들 확인 (실측 목록 비어 있음) |
| `routine/services` | 없음 → `[{service, group, actions, list, available}]` | fixtures/routine_services.json | 실측 |
| `routine/status` | 없음 → `[{id, expected(true/false/null), current}]` | 4222795; 파서 `cUx` | 번들 확인 |
| `routine/add` | `{"if":<조건>,"then":[{"type":"reboot","name":"","action":"start"}],"else":[…]?, "oneshot":true?, "enabled":true}` | 4223959 `p=…?"routine/set":"routine/add"; A.y(…,p,a.S())`; RoutineConfig.S() 3209300: id 는 있을 때만, `if`, `then`, else 는 있을 때만, oneshot 은 null 아니면, `enabled` | 번들 확인 |
| `routine/set` (수정) | 위 + `"id"` | 같은 곳 | 번들 확인 |
| `routine/set` (켜기/끄기) | `{"id":"<id>","enabled":false}` | 4224364 `A.J(["id",m,"enabled",b])` | 번들 확인 |
| `routine/del` | id 문자열 배열 `["<id>", …]` | 4223632 `"routine/del",a`, 호출부 4243282 (선택 항목 → id 목록) | 번들 확인 |
| `routine/expire` | id 하나를 담은 배열 — 방화벽 임시 규칙 해제용. 이 화면에서는 쓰지 않음 | 3740939 | 번들 확인 |

조건식(`if`) 모양 — 번들 3209300 직렬화와 4268900 생성 코드(`aJE`) 기준:
- 잎: `{"field":"time"|"day_of_week"|"day_of_month"|"datetime","operator":"=="|">="|"<="|"<","value":"…"}`. time 값은 `"HH:MM:00"`(brz 가 `:00` 붙임), 요일 값은 숫자 문자열 `"0"`(일)~`"6"`(토) (4283309 `"1,2,3,4,5"`=평일, `"0,6"`=주말).
- 여러 요일: `{"or":[요일잎…]}`, 한 요일이면 잎 그대로. 묶음: `{"and":[…]}` (원소 1개면 그 원소).
- 한 시각 1회: `and[요일, time == 시작]` (기본 operator `"=="`, 863318 `_.f="=="`).
- 시작~종료: `and[요일, time >= 시작, time <= 종료]`, 그리고 else 에 반대 동작(start↔stop, activate↔deactivate — 4271481 `XX`).
- 자정을 넘는 범위: `or[ and[요일, time >= 시작], and[요일+1, time < 종료] ]` (4269869 이후).
- action 의 `type` 은 서비스 이름, `name` 은 대상(목록이 있는 서비스용). 이 화면은 `list` 가 null 인 서비스만 다루므로 name 은 `""`(번들 4293905 `c7g` 도 null → "").
- 이 화면이 만든 모양이 아닌 조건(월별·날짜 지정 등)은 목록에 요약만 보이고 편집은 막음(켜기/끄기·삭제는 가능).

## 네트워크 스캔 HostScan (`HostScan.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `hostscan/params` | 없음 → `{type, ip, count, timeout, size, port:{start,end}}` | fixtures/hostscan_params.json | 실측 |
| `hostscan/start` (핑) | `{"type":"icmpping","ip":"192.168.0.20","count":3,"timeout":5,"size":100}` | 3881690 `new A.ER(B.vz,o[0],count,5,size,null)`; HostScan.S() 3144799 (null 아닌 필드만) | 번들 확인 |
| `hostscan/start` (ARP) | `{"type":"arpping","ip":"…","count":3,"timeout":5}` | 같은 곳 `new A.ER(B.pH,o[0],count,timeout,null,null)` | 번들 확인 |
| `hostscan/start` (TCP) | `{"type":"tcpscan","ip":"…","port":{"start":1,"end":1024}}` | 같은 곳 `new A.ER(B.vA,o[4],null,null,null,new A.a31(start,end))`; PortRange.S() `["start","end"]` | 번들 확인 |
| `hostscan/stop`, `hostscan/log/clear` | 없음 | 3882088, 3882425 | 번들 확인 |
| `hostscan/progressing` | 없음 → boolean | 3883453, fixture `false` | 실측 |
| `hostscan/log/read` | 없음 → 로그 문자열 | 3883644 `A.Z(J.H(g))`; 실측 `""` | 실측 |

- 기존 UI 는 1초마다 progressing → 진행 중이거나 방금 끝났으면 log/read.
- 횟수·크기·시간 제한의 허용 범위는 번들 배열(`a1.go`/`a1.id`)에서 값을 찾지 못함 → 화면 검증은 추정치(횟수 1~100, 크기 1~65000, 시간 1~60초). 포트는 1~65535 (번들 확인). 공유기가 거부하면 오류 토스트로 보임.
