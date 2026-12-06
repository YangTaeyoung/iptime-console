# 무선 · 메시 화면 API 근거

번들 = `/tmp/iptime-probe/raw/main.dart.js`, 오프셋은 바이트 위치. 비밀번호 값은 여기 적지 않는다.

## 메시 켜짐 여부 판단 (모든 무선 화면 공통)

- 기존 UI 는 시작 시 `easymesh/config` 조회 → `$.my = global.enable` (번들 ~2965515).
- `$.my` 가 참이면 무선(wireless), 고급(wireless_advanced), MAC 필터(wireless_mac), 멀티 브리지(wireless_multibridge), WPS(wireless_wps) 페이지가 모두 데이터를 읽지 않고 `B.dt`(비활성 안내, ko-KR `page.easymesh_guide.inactive_page` "Easy Mesh 활성화로 사용할 수 없는 페이지입니다…")만 그린다. 근거: `if($.my)g.p(0,A.M([B.dt],h))` 4750649, 4793753, 4805867, 4826580, 4838517, 그리고 각 `af()` 의 `s=$.my?3:4` (4759190 등).
- 메시가 켜진 상태에서 SSID·암호는 `easymesh_setup` 페이지가 `easymesh/config` 로 저장한다(아래).
- 이 콘솔도 같게 동작: 메시 켜짐 → 무선 화면은 easymesh/config 편집기, MAC 필터·WPS·멀티 브리지는 읽기 전용 + 안내, 무선 세부 설정(band/set)은 읽기 전용.

## 무선 네트워크 (Wireless.tsx)

### 조회
| 메서드 | params | 비고 |
|---|---|---|
| wireless/band/info | 없음 | 10초 폴링. channel `"52.50"` = 주채널.중심채널 |
| wireless/band/show | 없음 | 키 `num_of_stream`(단수)으로 온다 |
| wireless/info | 없음 | authenc_personal, recommend_authenc, width, mode |
| wireless/bss/show | 없음 | 메시 켜짐 상태에서는 실제 SSID 가 아닌 기본값(`iptime`)이 나온다(실측) |
| wireless/channel/list | `"2g"` (대역 문자열) | 번들 4760148 `A.y(B.k,null,"wireless/channel/list",e,...)`, e = bss 이름의 `split(".")[0]` (bDR 4792040). 라이브 확인: `"2g"`, `"5g"` 로 목록 응답. 기존 UI 는 목록이 비어 있지 않으면 맨 앞에 `"0.0"`(자동)을 넣는다 |
| easymesh/config | 없음 | 메시 켜짐일 때 SSID·암호 원본 |
| easymesh/info | 없음 | 대역별 메시 노드 수 |

### 쓰기
- **wireless/channel/scan** — params `"5g"` (대역 문자열). 번들 4758038 `Lq(a)` → 호출부 bCH 의 `p.d` = `b4.gbx().split(".")[0]` (bDs). 결과 항목에서 `channel`, `best_channel`, `ssid`(배열) 만 쓴다(4781249). DFS `silence`/`switching` 이면 기존 UI 가 막는다. **번들 확인**. 설정은 바꾸지 않는 검색이지만 rpc-read.sh 가 거부해 실측하지 못함.
- **wireless/bss/set** (메시 꺼짐일 때) — **번들 확인**
  - 수정: WirelessBss toJson(de3, 724456) 전체
    `{"commit":true,"bss":"2g.1","enable":true,"ssid":"…","hide":false,"authenc":"wpa2psk_aes","password":"…","channel":"<band/show 의 channel>","radius":null,"access":"all","maxsta":0,"band":[]}`
    기존 UI 는 bss 에 band/show 의 channel·mode 를 합친 뒤 보낸다(`anp(channel, mode)` 4760148 부근). commit 은 fromJson 기본값 true.
  - 끄기: `{"bss":"2g.1","enable":false,"commit":true}` (4779117 bCx)
  - 추가: 위 전체 모양, `commit:true`, bss = 대역별 1~4 중 첫 빈 번호(axT, `for(q=1;q<=4;++q)`).
- **wireless/bss/clear** — params `"2g.2"` (bss 문자열). 4786232 `A.y(B.k,null,"wireless/bss/clear",m.gbx(),...)`. **번들 확인**
- **wireless/band/set** (메시 꺼짐일 때) — WirelessBand toJson(3333787) + `commit:true` (4803376 `p.d.vO(!0)`). **번들 확인**
  `{"commit":true,"band":"5g","channel":"36.50","mode":"11ax","width":160,"country":"KR","beacon_interval":100,"power":100,"wps":true,"vht_for_2g":false,"wmm":true,"num_of_streams":2,"distance":0,"mu_mimo_mode":true,"stbc":true,"ldpc":true}`
  - 주의: 응답 키는 `num_of_stream`, 기존 UI 는 `num_of_streams` 를 읽어(없으면 1) 그대로 보낸다. 이 콘솔은 `num_of_streams = num_of_stream` 값을 보낸다 → 값 차이는 **추정**(공유기가 이 키를 쓰는지 미확인).
  - 범위: power 1~100, beacon 20~1000 (번들 bBp/bBg `cDD(a,100,1)`, `cDD(a,1000,20)`).
  - 채널 크기를 바꾸면 채널을 `"0.0"`(자동)으로 되돌린다 — 이 콘솔의 동작(목록이 현재 크기 기준이라서).
- **easymesh/config — 공통 무선(wifi_all)** — **번들 확인** (aTF 3682886)
  `{"global":{"enable":true},"wifi_all":[{"type":"main","enable":true,"hide":false,"access":"all","authenc":"wpa3saewpa2psk_aes","ssid":"…","password":"…"},{"type":"guest",…}]}`
  - authenc 가 `open_none` 이면 password `""` (aTG).
  - global.enable 은 현재 값을 그대로 넣는다(바뀌지 않으면 재시작 없음; 바뀌면 기존 UI 는 재시작 확인 후 재부팅 대기).
- **easymesh/config — 대역별(wifi_band)** — **번들 확인** (aTR 3691010)
  - 전체: `{"wifi_band":[{"band":"5g","enable":true,"separated":true,"bss":[{EasyMeshWiFi main},{guest}]}]}`, open_none·owe_aes 면 password `""` (aTk).
  - 켜기/끄기만: `{"wifi_band":[{"band":"5g","enable":false}]}`
  - 대역마다 한 번씩 호출한다(기존 UI 도 대역별로 저장).
  - 보안 선택지(번들 5999626): 공통 `[wpa3saewpa2psk_aes, wpa2psk_aes(“WPA2(2.4/5G)·WPA3(6G)”), open_none]`, 2.4/5G `[wpa3saewpa2psk_aes, wpa2psk_aes, open_none]`, 6G `[wpa3sae_aes, owe_aes(“암호 없음”)]`.
  - 게스트 access: 사용 안 함(enable false) / all / internet (B.O2).
  - 검사: SSID 32바이트, 암호 8~63바이트 또는 16진 64자(dkw).

## 무선 MAC 필터 (MacFilter.tsx) — 모두 **번들 확인**

- 조회 `wireless/mac/show` → `[{bsstag, policy, maclist:[{mac, info}]}]`. maclist 항목 모양은 WirelessMacStation toJson `{mac, info}` 으로 추정(실측 목록이 비어 있음).
- `wireless/mac/policy` — `{"bsstag":"2g.1","policy":"accept"}` (WirelessMacAuth toJson 3337580 은 maclist 를 빼고 보냄; 호출 4819826). policy 값: off / accept / drop.
  - 라벨은 ko-KR 원문을 따른다: accept = "등록된 무선 MAC주소 차단", drop = "등록된 무선 MAC주소 허용".
- `wireless/mac/add` — `{"bsstag":"2g.1","maclist":[{"mac":"AA:BB:…","info":"설명"}]}` (4825255)
- `wireless/mac/del` — `{"bsstag":"2g.1","maclist":["AA:BB:…"]}` (4821298, 4825125). 수정 = del 후 add (기존 UI 와 같음).
- 최대 개수: wireless/info `maxmac`.
- 접속 기기 고르기: `network/interface/lan/stations` 의 무선 기기 중 bss 대역이 같은 것.

## WPS (Wps.tsx) — **번들 확인**

- 조회 `wireless/wps/info` → `[{band, mode, status: run|success|fail|stop, timeout}]` (B.W8). 진행 중이면 2초 폴링.
- `wireless/wps/start` — `{"mode":"ap","band":"2g"}` (4845088 bE1)
- `wireless/wps/stop` — `"2g"` (대역 문자열) (4845391 bE2, 생성부 `new A.bE2(n)` n = 대역)
- 대역별 WPS 사용 여부는 band/show 의 `wps`.

## 멀티 브리지 (Bridge.tsx) — **번들 확인**

- 조회 `wireless/client/show`, `wireless/client/info`(10초 폴링).
- `wireless/client/set` — WirelessClient toJson + `commit:true` (4836416 `o.vO(!0)`)
  `{"commit":true,"band":"5g","enable":true,"type":"bridge","bssid":"","ssid":"…","authenc":"wpa2psk_aes","password":"…"}` (type: bridge | wan). bssidFixed 는 보내지 않는다.
- `wireless/scan` — params `"5g"` (대역 문자열). `cyF(a)` 964577, 호출부 cLt(o, `"band5g".replace("band","")`). 결과는 ssid 빈 것 제외. 고르면 ssid·authenc 만 채운다(기존 UI `ano(authenc, ssid)`; bssid 는 그대로). 지원 안 하는 authenc 면 "확장이 불가능한 AP" 로 거부.
- 무선 WAN 은 한 대역만(기존 UI `warning_wan`). DFS 중에는 검색 막음.

## EasyMesh (Mesh.tsx)

- 조회 `easymesh/info`, `easymesh/show/agent`(30초 폴링), `easymesh/config`.
- show/agent 에서 쓰는 필드만 읽는다(radiolist·wifi_config 의 pw 는 읽지도 그리지도 않음).
  - 연결 관계: agent.upstream_mac → 윗단 노드 mac. `port` = 이 노드의 윗단 연결 포트, `upstream_agent_port` = 윗단 노드 쪽 포트(실측: 침실 port_stat 2번 1000M ↔ 거실 port 1, upstream_agent_port 2 로 일치).
  - 연결됨 판단: agent 의 `apcp-status` 가 OK 이고 `node_exist` 가 0 이 아니면 연결됨 — **추정**(기존 UI 에서 이 필드 해석 코드 못 찾음). `status` 값(실측 "ONBOARDING")은 해석하지 않고 그대로 표시.
  - port_stat 의 `65537` 을 "WAN" 으로 표시 — **추정**(컨트롤러에서 누적 바이트가 가장 크고 링크 1000).
- 메시 켜기/끄기 — **번들 확인** (aTF 3682886): 끄기 `{"global":{"enable":false}}`, 켜기 `{"global":{"enable":true},"wifi_all":[…]}`. 값이 바뀌면 기존 UI 가 `common.msg.reboot_confirm`("공유기가 재시작 됩니다") 확인 후 재부팅을 기다린다.
- 고급 설정 — 항목마다 따로 호출, 모두 **번들 확인**:
  - `{"global":{"syncauth":bool}}` 3667292
  - `{"global":{"bh_wired_lock":bool}}` 3667906
  - `{"global":{"bh_sae":bool}}` 3674782
  - `{"global":{"steering_level":n}}` 3671102, 슬라이더 1~10 (`A.Vy(9,…,10,1,…)`)
  - `{"global":{"density_control":{"enable":bool,"rssi":n}}}` 3669055/3670306, rssi -100~-40, -70 이상이면 확인(`density_control_confirm`)
  - `{"global":{"ft_band":["5g",…]}}` 3671744
  - `{"global":{"auto_reboot":{"enable","hour","min","seq_reboot","controller_reboot","day":["sun".."sat"]}}}` 3659171, 켜고 요일이 비면 거부(`common.msg.select_day`)

## 미확인 · 실측 필요

- 쓰기 전부 라이브 미실행(규칙상 쓰기 금지). 모양은 번들 근거.
- band/set 의 `num_of_streams` 값 처리.
- mac/show 의 maclist 항목 실제 키.
- wireless/channel/scan, wireless/scan 응답 실측(스크립트가 scan 을 거부).
- show/agent 의 무선 백홀 노드 `connection` 값(실측은 모두 WIRED).
