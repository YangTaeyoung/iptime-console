# 시스템 그룹 API 노트

번들 = `/tmp/iptime-probe/raw/main.dart.js` (바이트 오프셋). 확신도: **번들 확인** / **커뮤니티 확인** / **추정** / **미확인**.
조회 실측 응답은 `fixtures/` 참고. `admin/*`, `config/*`, `reboot/*`, `firmware/upgrade*` 는 rpc-read.sh 가 막아 실측하지 않았다.

## 관리자 계정 (Admin.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `admin/changed` | 기본 계정에서 바꿨는지 (bool) | 없음 | 번들 확인 @3420311 |
| `default/admin` | 공장 기본 계정 방식 여부 (bool, 실측 true) | 없음 | 번들 확인 @3947865 — 로그인 직후 `changed==false && default==true` 이면 계정 변경을 강요한다 |
| `session/info` | 지금 로그인한 IP | 없음 | fixtures |
| `captcha/new` | 보안 문자 이미지 URL(문자열) | 없음 | 번들 확인 @814766 (`L1()`), 결과를 NetworkImage 로 띄움 |
| `admin/account` | 아이디·비밀번호 변경 | `{"id": "...", "pw": "...", "captcha": {"text": "...", "url": "<captcha/new 결과>"}}` | 번들 확인 @3426151 `new A.q_(id,pw,null,null,new A.rd(text,url),null)` → LoginInfo.toJson(`id`,`pw`, null 이 아닌 `captcha`). 현재 비밀번호 확인 없음. 결과 `null` 이면 실패. 성공 시 원본 UI 는 `/` 로 이동(재로그인) |
| `admin/auth` (조회) | 로그인 정책 | 없음 → `{auth: "basic"\|"session", timeout, captcha: {use: "disable"\|"always"\|"enable", tolerance}}` | 번들 확인 @3419665 (AdminInfo/CaptchaInfo 파싱), enum @`B.uU`, `B.W9` |
| `admin/auth` (저장) | 로그인 정책 저장 | `{"auth":"session","timeout":60,"captcha":{"use":"enable","tolerance":3}}` | 번들 확인 @3429900 `A.y(...,"admin/auth",C1())` — AdminInfo.toJson 전체. 범위 timeout 1~60, tolerance 1~99 (`a5W(a,60,…)`, `a5W(a,99,…)`). 기본값 `pR(session,60,pT(enable,3))` |
| `admin/auth/info` | 세션 timeout 만 쓰는 조회 | 없음 | 번들 확인 @2956475 (세션 연장 타이머용). 화면에는 `admin/auth` 를 쓴다 |
| `admin/email` (조회/저장) | 관리자 이메일 | `{"smtp","from","to","id","pw"}` 전부 문자열 | 번들 확인 @3433956 `A.y(...,"admin/email",C5())` — AdminEmail.toJson. 실패 시 error.data 가 필드 이름(`page.account.valid.items.<필드>`) — data 위치는 **추정** |
| `admin/email/is_set` | 설정 여부 (bool) | 없음 | 번들 확인 @3421016 |
| `admin/email/clear` | 이메일 설정 삭제 | 없음 | 번들 확인 @3430800 |

## 원격 관리 (Remote.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `http/config` (조회) | 접속 방식·포트 | 없음 → `{mode:"HTTP"\|"HTTPS"\|"BOTH", http_port, https_port, remotehttp_flag, remotehttp_port, remotehttps_flag, remotehttps_port}` | fixtures, enum `B.aEk` |
| `http/config` (접속 프로토콜 저장) | | `{"mode":"BOTH","http_port":80,"https_port":443,"commit":true}` — 포트는 해당 프로토콜이 켜질 때만 | 번들 확인 @acl 영역 `new A.K4(p.Q,j,i,null,…)`; K4.toJson 은 null 필드를 빼고 항상 `commit:true` 를 붙인다 |
| `http/config` (원격 관리 포트 저장) | | `{"remotehttp_flag":true,"remotehttp_port":9632,"commit":true}` (HTTPS 는 `remotehttps_*`) | 번들 확인 `r0()` — 원본은 프로토콜별로 한 쌍씩 보낸다. 두 쌍을 한 번에 보내는 경우는 **추정**(K4 직렬화상 유효). 저장 전 `admin/changed` 가 false 면 원본도 막는다 |
| `http/config` (`{"commit":true}`) | 인증서 생성 뒤 반영 | `{"commit":true}` | 번들 확인 `xB()` |
| `httpsd/port` | HTTPS UI 지원 여부 판정에만 씀(`api/has`) | — | 번들 확인 @3351835. 화면에서 호출하지 않음 |
| `https/cert/info` | 인증서 정보 `{mode:"NONE"\|"SELF"\|"SSL", self:{notbefore,notafter,cn,san[],valid}, ssl:{…}}` | 없음 | fixtures, CertInfoAll |
| `https/cert/config` | 사용할 인증서 선택 | `{"mode":"SELF"}` / `{"mode":"SSL"}` | 번들 확인 `qD()` `A.J(["mode",o.b])` |
| `https/cert/gen` | 자체 서명 인증서 생성·갱신 | 없음, 뒤이어 `http/config {"commit":true}` | 번들 확인 `xB()` |
| `https/cert/get` | 인증서 내려받기 | `{"mode":"SELF"}` → `{mode, crt}` (crt = base64) | 번들 확인 `FP()` — `data:application/octet-stream;…;base64,`+crt, 파일명 `cert_yyyyMMdd_HHmmss.crt` |
| `https/cert/set` | SSL 인증서 올리기 | `{"mode":"SSL","crt":"<base64>","key":"<base64>"}` → `{status:"OK"\|"WARNING"\|…}` | 번들 확인 `xC()` `new A.atf(mode, base64(crt), base64(key))` (CertSet.toJson). mode 직렬화가 enum 이름 문자열인지는 **추정** |
| `https/cert/del` | 저장된 인증서 삭제 | 없음 | 번들 확인 `qD()` |
| `acl/config` | 접속 허용 주소 요약(읽기 전용) | 없음 | fixtures. 편집은 보안 그룹 `/security/access` |
| `httpd/direct/portcfg` | ipTIME ID 직접 접속 포트 `{mode, port, suggested}` | 저장: `{"mode":1,"port":N}` / `{"mode":0}`, 범위 10000~32767 | 번들 확인 @3910555 `Bq()` |
| `cert/remote` | — | 화면에 넣지 않음 | 번들 @3891272: ICC(클라우드) 인증서 등록 흐름(`icc/cli/enroll/*`)의 일부라 원격 관리와 무관 |

## 펌웨어 (Firmware.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `firmware/info` | 버전("16.000")·빌드일·`firmup_duration`(초)·`max_size` | 없음 | fixtures, 번들 @3786096 |
| `firmware/version/latest` | 최신 버전 문자열("16.016") | 없음 | fixtures, 번들 @3786954 (`A.lL` 로 숫자 비교). 표시는 "16.01.6" (`Ns()`) |
| `firmware/upgrade/prepare` | 업그레이드 준비 | `{"method":"auto"}` / `{"method":"manual"}` | 번들 확인 @3792223, @3792737 |
| `firmware/upgrade/online` | 온라인 업그레이드 시작 | 없음 | 번들 확인 @3792483. 앞뒤로 `session/update` (`A.Tj()`) |
| `/cgi/firmware.cgi` (HTTP POST) | 파일 업그레이드 | multipart/form-data, 필드 `file`, 파일명 `upgrade`, `application/octet-stream`. 503 이면 잠시 뒤 한 번 재시도, 200 이면 성공 | 번들 확인 `l1()`·`bTy` |
| `firmware/upgrade/status` | 진행 폴링(1초) | 없음 → `{stage:"idle"\|"starting"\|"checking"\|"downloading"\|"waiting"\|"writing"\|"succeeded"\|"failed", downloading:%, failed:"download"\|"format"\|"version"\|"internal"}` | 번들 확인 @3794761, enum `B.aEp`/`B.aEt`. `writing` 이 되면 폴링을 멈추고 `firmup_duration` 초 카운트다운 후 `/` 로 이동 |
| `easymesh/show/agent` | 메시 공유기 version/latest_version (읽기 전용) | 없음 | fixtures |

파일 이름 규칙: `_(\d{1,2})_(\d{3})` → 버전. 14 미만은 거부, 14.0~14.9 는 "모든 설정 초기화" 확인 (번들 확인 `l1()`).

## 백업·재시작 (Maintenance.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `config/backup` | 설정 백업 | 없음 → base64 문자열. 오류 -31996 = 초기 상태라 백업할 것 없음 | 번들 확인 @4451679. 파일명 `Backup_<product/info name 에서 "ipTIME " 뒤>_yyyyMMdd_HHmmss.config` |
| `config/restore` | 설정 복구 | `{"filename":"<고른 파일 이름>","data":"<파일 base64>"}` → 결과 null 이면 실패 | 번들 확인 @sysmisc `bxa` — `filename` 은 `$.d__` (파일 선택 시 `PlatformFile.name`), `data` 는 `B.jG`(base64, urlSafe=false) |
| `config/reset` | 공장 초기화 | 없음 | 번들 확인 `bx6` |
| `reboot/now` | 즉시 재시작 | 없음 | 번들 확인 |
| `reboot/timer` (조회/저장) | 자동 재시작 | `{"run":true,"hour":4,"min":0,"days":["Mon","Wed"]}` | 번들 확인 `ya()` AutoReboot.toJson; days 는 `common.day.*` 의 첫 글자 대문자(`do8`) → `Sun`~`Sat`. 저장 전 요일이 비면 원본도 막음 |
| `easymesh/config` | `global.enable` 이 true 면 자동 재시작 대신 EasyMesh 고급 설정 안내 | 없음 | 번들 확인 — `$.my`(EasyMesh 사용) 일 때 원본도 `auto_reboot.easymesh_notice` 만 보여 줌 |
| `product/info` | 모델명, `reboot_period`(재시작 대기 초) | 없음 | fixtures |

## 시간·LED (TimeLed.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `time/config` (조회) | `{timeserver, timezone(분), daylight_saving, timestamp}` | 없음 | fixtures. `timestamp` 는 `Z` 가 붙어도 공유기 현지 시각(실측: KST 16:40 에 `…T16:40:51Z`) |
| `time/config` (저장) | | `{"timeserver":"time.windows.com","timezone":540,"daylight_saving":false}` | 번들 확인 `bx1` — Time.toJson. 서버 프리셋 목록 `B.pe` |
| `system/name` | 공유기 이름 | 조회 없음 → 문자열 / 저장 params = 문자열 | 번들 확인 `bwW` |
| `led/config` (조회) | `{mode:"on"\|"off"\|"schedule", on?, off?}` | 없음 | fixtures, enum `B.W6` |
| `led/config` (저장) | | `{"mode":"on"}` / `{"mode":"off"}` / `{"mode":"schedule","on":22,"off":7}` | 번들 확인 `bxl` — schedule 일 때만 on/off(시, 정수). 화면 순서 `[on]시 부터 [off]시 까지 꺼짐` (`aiM`) |
| `led/status` | 지금 LED 켜짐 (bool) | 없음 | fixtures |

## 로그·알림 (Logging.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `syslog/active` | 로그 기록 켜기 (bool) | 저장 params = `true`/`false` | 번들 확인 @4388271 (`A.y(B.k,300,"syslog/active",c.a,…)`) |
| `syslog/max` | 최대 보관 건수 | 없음 | fixtures |
| `syslog/email/config` (저장) | 메일 보고 | `{"daily_report":true,"hour":3,"clear_after_send":false}` — `hour` 는 daily_report 가 true 일 때만 | 번들 확인 `uR()` |
| `syslog/email/send` | 지금 보내기 | 없음 → `"done"` | 번들 확인 @4389931 |
| `admin/email/is_set` | 메일 보고 가능 여부 | 없음 | 번들 확인 (로그 화면도 먼저 확인) |
| `historyd/config` | 연결 이력 수집 | 저장 `{"enable":true}` (또는 `{"wan_speed":N}`) | 번들 확인 `z8(new A.pX(a,null,null))` — HistoryConfig.toJson 은 null 필드를 뺌 |
| `historyd/storage` | 저장 위치 | 저장 `{"storage_type":"usb"\|"memory"}` + 옮길 때 `"migrate":true` | 번들 확인 `Mh()` |
| `historyd/clear` | 이력 삭제 | 없음 | 번들 확인 |

`wan_speed`(실측 -1)의 의미를 확인하지 못해 화면에서 편집하지 않는다. `power/report_on_error` 는 미지원이라 제외.

## SNMP·TR-069 (Snmp.tsx)

| 메서드 | 용도 | params | 확신도 · 근거 |
|---|---|---|---|
| `snmp/get` | SNMPConfig 조회 | 없음 | fixtures |
| `snmp/set` | 저장 | 켤 때 조회와 같은 모양 `{enable,version:2\|3,port,info:{sysname,location,contact,desc},v2c:[{permission:"ro"\|"rw",enable,community}],v3:[{permission,enable,user,security_level:0\|1\|2,auth_type:0~5,auth_pass,priv_type:0~3,priv_pass}]}`; 끌 때 `{"enable":false}` | 번들 확인 `pw()`/`GR()`, enum `B.mQ`(ro/rw), `B.Wf`(0 noAuthNoPriv,1 noPriv(인증만),2 authPriv), `B.VJ`(MD5,SHA,SHA224,SHA256,SHA384,SHA512), `B.W7`(DES,AES,AES192,AES256) |
| `snmp/trap/get`·`snmp/trap/set` | Trap | `{"enable":true,"hostip":"…","port":162}` | 번들 확인 (SNMPTrap.toJson) |
| `cwmp/get` | CWMPConfig 조회 (diag 포함) | 없음 | fixtures |
| `cwmp/set` | 저장 | 켤 때 `{active:true, acs:{inform,interval,time,url,user,pass}, cpe:{interface,port,user,pass}}`; 끌 때 `{"active":false}` | 번들 확인 `vc()`/`Nv()` (CWMPConfig.toJson — diag 없음) |
| `cwmp/status` | `"unknown"\|"connecting"\|"connected"\|"connect_error"` | 없음 | fixtures + ko-KR `cwmp.status.*` 키 — 값 목록은 **추정** |
| `assistance/icc/config`·`assistance/icc/info`·`assistance/config` | 원격 지원 상태(읽기 전용) | 없음 | fixtures |

원격 지원 켜기/끄기는 넣지 않았다. 원본은 `assistance/config`(bool) 또는 `assistance/icc/config {"run","hours"}`(번들 확인 `bxO`/`bxT`) 를 쓰지만, ICC 등록(`icc/cli/enroll*`)과 오류 매핑(`cKi`)까지 얽혀 있어 실측 없이 쓰기를 넣지 않았다.
