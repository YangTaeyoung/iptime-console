# status — API 노트

번들 오프셋은 `/tmp/iptime-probe/raw/main.dart.js` 의 바이트 오프셋. 이 그룹의 쓰기는 `syslog/clear` 하나뿐이다.

## 접속 기기 (`Devices.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `network/interface/lan/stations` | 없음 (15초 갱신) | fixtures, 대시보드와 같은 형태 | 실측 |
| `easymesh/show/agent` | 없음 → `{controller:[…], agent:[…]}` 의 `mac`·`nickname` 으로 upstream_mac 이름 매핑 | fixtures/easymesh_show_agent.json | 실측 |
| `dhcpd/lease/show` | 없음 → `[{mac, ip, remaining, desc}]`, desc 를 이름 보조로 | fixtures | 실측 |
| `product/info` | 메시 정보가 없을 때 컨트롤러 MAC·이름 대체 | fixtures | 실측 |

## 시스템 로그 (`Logs.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `syslog/show` | `{"count":100}` 최근 100건, `{"count":100,"before":<가장 작은 id>}` 이전 100건 | 실측(브리프), src/features/dashboard/logs.ts | 실측 |
| `syslog/clear` | 없음. 응답 `"done"` | 4389916 `A.y(B.k,300,n?"syslog/clear":"syslog/email/send",null,…)` | 번들 확인 |

- params 없이 부르지 않는다(수만 건 반환).
- level: fixture 에 1(25444건)·2(7건, 악성 스크립트 감지 등)만 있음. 1=정보, 2=주의로 표시. 3 이상은 '경고'로 표시하지만 실제로 나오는지는 미확인.
- 종류 분류·문구 정리는 dashboard/events.ts 의 parseEvent·kindMeta·nameMacs 재사용.

## 연결 이력 (`History.tsx`, `charts.tsx`)

공통: `s_id` 는 **0** (이 공유기 자신). 실측에서 `{"s_id":0,"duration":1}` 로 `history/station/rssi/min` 이 12초 만에 결과를 줌. `s_id:1` 은 20초 안에 응답 없음(번들 3854315 의 `new A.ow(1,…)` 는 원격 사이트용으로 보임 — 추정).
기간(번들 5528981 부근 `A.fx(label, days, resolution, …)`): 24시간 = duration 1 / resolution 300, 1주 = 7/3600, 2주 = 14/7200, 1개월 = 31/21600, 2개월 = 62/43200. duration 단위는 일, resolution 은 초. `historyd/storage.duration`(보관 일수)보다 긴 기간은 숨김.
대역 값은 `"2g"`/`"5g"`/`"6g"` (번들 `A.nt("2.4G","2g",…)` 의 `.d`).

| 메서드 | params | 응답 | 근거 | 확신도 |
|---|---|---|---|---|
| `historyd/config` | 없음 | `{enable, wan_speed}` | fixtures | 실측 |
| `historyd/storage` | 없음 | `{storage_type, duration, usb_supported}` | fixtures | 실측 |
| `history/station/count/max` | `{"s_id":0,"duration":1}` (HistoryReqDTO.S(): port 는 있을 때만) | `[{agent_mac, agent_name, band, timestamp, count}]` | 3120969 `r.B(0,"s_id")…"duration"…if(s!=null)"port"`; 파서 `cUm` / HistoryCount | 번들 확인 (실측은 20초 타임아웃) |
| `history/station/count/chart` | `{"s_id":0,"agent_mac":"58:86:94:00:00:01","duration":1,"band":"5g","resolution":300}` | `[{c_timestamp, timestamp, count}]` | 3498632 `new A.atq(o.d,o.f,p.at.d,p.gaH().d,p.at.e)`; HistoryBandCountReqDTO.S() `["s_id","agent_mac","duration","band","resolution"]` | 번들 확인 (실측 타임아웃) |
| `history/station/count/stalist` | `{"s_id":0,"agent_mac":"…","band":"5g","timestamp":<막대의 timestamp>}` | MAC 문자열 배열 | 3499448 `new A.atr(p,l,o.d,a.b)` (a.b = HistoryBandStationCount.timestamp); S() `["s_id","agent_mac","band","timestamp"]` | 번들 확인 |
| `history/station/rssi/min` | `{"s_id":0,"duration":1}` | `[{station_mac, timestamp, rssi, agent_mac, agent_name, band}]` | 3523914 `Ac(new A.ow(…))`; 실측 | 실측 |
| `history/station/rssi/chart` | `{"s_id":0,"station_mac":"…","port":null,"duration":1,"resolution":300}` | `[{c_timestamp, timestamp, agent_mac, agent_name, band, rssi}]` | 3524138 `new A.rl(m,n,null,l.d,l.e)`; HistoryStationReqDTO.S() 는 port 를 null 이어도 항상 실음 | 번들 확인 (실측 타임아웃) |
| `history/station/disconnection/count/max` | `{"s_id":0,"duration":1}` | `[{start, station_mac, agent_mac, agent_name, count}]` | 4917900 부근 `LN`; 파서 a2L | 번들 확인 (실측 타임아웃) |
| `history/station/disconnection/count/chart` | rssi/chart 와 같은 모양 | `[{start, count}]` | 3511554 `LM(new A.rl(k,l,null,o.d,o.e))` | 번들 확인 |
| `history/station/connection/state` | `{"s_id":0,"start":<구간 start>,"station_mac":"…"}` | `[{agent_mac, agent_name, timestamp, state}]` | 3512204 `new A.att(p.a.d,a.gc1(a),p.a.f)`; S() `["s_id","start","station_mac"]` | 번들 확인 |

- `state` 숫자의 의미(1=연결, 0=끊김)는 기존 문구(page.history.network.msg.connection_station / disconnection_station)에서 짐작한 것 — **추정**.
- 이력 조회는 공유기에서 10~30초 걸리고 요청을 직렬로 처리한다. 동시에 여러 개를 보내면 모두 늦어지므로 화면은 count/max 를 먼저, 그 다음 기기별 표(rssi/min 또는 disconnection/count/max 중 보이는 탭 하나)를 불러오고, 차트는 고를 때만 부른다. staleTime 5분, 재시도 없음.
- 이력 기능이 꺼져 있으면(`historyd/config.enable=false`) 조회하지 않고 /system/logging 링크를 안내.
- `historyd/config` 쓰기(`{enable,…}`)와 `historyd/storage` 쓰기(`{storage_type, migrate?}`, 4929605)는 시스템 > 로그·알림 화면 담당이라 여기 넣지 않음.
