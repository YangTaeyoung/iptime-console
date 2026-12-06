# USB · 공유 화면 API 노트

오프셋은 `/tmp/iptime-probe/raw/main.dart.js` 의 바이트 위치. 확신도: **번들 확인** / **실측**(rpc-read.sh 조회) / **추정**.

공통: 서비스 설정을 저장한 뒤 기존 UI 는 `usb/service/apply` 를 `["<service>"]` 로 부르고 `usb/service/status ["<service>"]` 로 상태를 다시 읽는다(895213 `qe(a)` = `A.y(…,"usb/service/apply",A.a([a]))`; samba 4585121, ftp 4533713, media 4562254, torrent 4610162, cupsd 4575358 모두 같은 순서). 화면도 `useServiceConfig`(shared.tsx) 에서 저장 → apply 순서로 부른다.

## USB 장치 (`Devices.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `usb/show` | 없음 → `{numb_of_slot, device_list:[{devname, slotid, manufacturer, type, part_table, storage:[{devname, mountpath, filesystem, totalsize, freesize, totalsize_numeric?, startsector?, sectorsize?, status}], printer?, cdc?}]}` | fixtures, 실측 | 실측 |
| `usb/event/count` | 없음 → 정수 | 실측(263). 5초마다 읽어 값이 바뀌면 usb/show 를 다시 읽는다 | 실측 |
| `usb/mount/list` | 없음 → `{mount:[{devname, path, filesystem}], folder:[{name}]}` | 실측 | 실측 |
| `partition/supported_fs` | 없음 → `["EXFAT","NTFS","FAT32","EXT4"]` | 실측 | 실측 |
| `usb/umount` (제거) | `"sda"` (장치 devname 문자열) | 4487788, 호출부 4501766 `this.a.B4(this.b.gjb())` — b 는 장치(n, storage 목록을 가진 객체) | 번들 확인 |
| `usb/mount` (사용) | `"sda"` | 4488371, 4501821 | 번들 확인 |
| `partition/del` | `"sda1"` (파티션 devname 문자열) | 4491383 `A.y(…,"partition/del",a.gjb())` | 번들 확인 |
| `partition/add` | `{devname:"sda", startsector:<빈 영역 startsector>, size:<바이트>}` → 새 파티션 devname 문자열 | 4480646, 691257 `ddW` `A.J(["devname",…,"startsector",…,"size",…])` | 키는 번들 확인. size 단위가 바이트라는 것은 **추정**(빈 영역의 totalsize_numeric 이 바이트이고 번들이 `크기×단위배수`로 계산) |
| 포맷 | `"<fs>/format"` 메서드에 `"sda1"` | 894744 `cKW` (EXT4→ext4/, NTFS→ntfs/, FAT32·VFAT→fat32/, EXFAT→exfat/ + "format"), 4481100 `A.y(…,f,g)` g = devname. `api/has` 로 ext4·ntfs·fat32·exfat/format 지원 실측(btrfs 미지원) | 번들 확인 |

- 파티션 생성은 기존 UI 처럼 `partition/add` → 응답 devname 으로 `<fs>/format` 을 잇달아 부른다. 포맷 진행률 조회 메서드는 찾지 못해 넣지 않았다.
- 포맷·삭제·생성은 장치/파티션 이름을 직접 입력해야 버튼이 켜진다.
- 디스크 검사(fsck)·스크럽은 `btrfs/scrub` 이 미지원이고 검사 메서드를 확인하지 않아 넣지 않았다.

## 사용자 계정 (`Users.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `nas/user/show` | `{service:"samba"\|"ftp"\|"torrent"…}` → `[{service, enable, id, password, folder, permission:"rw"\|"ro", slotid}]` | 4503172 `A.J(["service",p])`, 실측 | 실측 |
| `nas/user/info` | 없음 → `[{service, maxuser}]` | fixtures | 실측 |
| `nas/user/add` | `{service, enable, id, password, permission, folder, slotid}` — folder "" = 모든 폴더, 새 계정 slotid null | 3163104 NASUser toJson, 기본값 4331075 `new A.oy(B.f_,!0,"","",B.kA,"",null,!1)`; permission 값 5784222 `B.mQ` rw/ro | 번들 확인 |
| `nas/user/modify` | add 와 같은 모양 (id 가 같을 때) | 4643246 | 번들 확인 |
| 아이디 변경 | `nas/user/del {service, id:[기존 id]}` 후 `nas/user/add` | 4643094 | 번들 확인 |
| `nas/user/del` | `{service, id:["id", …]}` | 3164672 NASDel toJson, 4645362 | 번들 확인 |
| 저장·삭제 후 | `usb/service/apply [service]` | 4643264 다음 `A.qe(g.a.e.b)` | 번들 확인 |
| `nas/user/show/online` | 없음 → `[{service, id, ip, access_time}]` | 모델 NASOnline | 번들 확인 |
| `fm/guest/account` 조회 | 없음 → `[{id, pw, enabled, readonly}]` | fixtures | 실측 |
| `fm/guest/account` 저장 | `{id, pw, enabled, readonly}` (추가·수정 같은 메서드) | 4557929 `A.y(…,"fm/guest/account",k)` k = Guest, toJson 3107182 | 번들 확인 |
| 게스트 아이디 변경 | `fm/guest/account/delete {id:<기존>}` 후 저장 | 4557249 | 번들 확인 |
| `fm/guest/account/delete` | `{id}` (하나씩) | 4546612 | 번들 확인 |
| `fm/guest/online` | 없음 → `[{id, ip, readonly, login_time}]` | 모델 GuestOnline | 번들 확인 |
| 게스트 섹션 노출 | `api/has "fm/list"` 가 true 일 때 | 4500233 부근 `A.y(…,"api/has","fm/list")` | 번들 확인 |

## 파일 공유 (`Services.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `samba/config` 저장 | `{enable, name, workgroup, protocol:["smb1"\|"smb2"], network_trash, remote_access, remote_port}` | 3230418 SambaConfig, protocol 값 5791207 `B.VR` | 번들 확인 |
| `ftp/config` 저장 | `{enable, port:{ftp, http}, charset, passive_port:{min, max}, anonymous}` | 3085429 FTPConfig toJson, charset 값 5791387 `B.VT` AUTO/UTF-8/EUC-KR/GB2312/BIG-5 | 번들 확인 |
| `ftp/port/list` | 없음 → `[포트, …]` (NAT 고급의 FTP 비정규 포트) | 4003144 | 번들 확인 |
| `ftp/port/add` | `포트` (정수 하나) | 4018826 `A.aJ(…)` | 번들 확인 |
| `ftp/port/del` | `[포트]` | 4019414 | 번들 확인 |

## 미디어 · 토렌트 (`Media.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `media/config` 저장 | `{enable, name, folder}` | 4562254, fixtures 모양 | 번들 확인 |
| `media/db/show` | 없음 → `{dbfolder, dbstatus, dbupdated_time}` | fixtures | 실측 |
| `media/db/update` | 없음 | 4563536 (params null) | 번들 확인 |
| 토렌트 저장 | ① `nas/user/add {service:"torrent", enable, id, password, permission, folder, slotid:0}` ② `torrent/config {enable, completed_and_clear, webport}` ③ apply | 4609700~ `amY(0)`(slotid=0) → nas/user/add → torrent/config → qe("torrent"); TorrentConfig toJson 3272242 | 번들 확인. 로그인을 끄면 id·password 를 ""로 보내는 것은 번들(`lY("")`, `iw("")`) 확인 |
| 토렌트 다운로드 폴더·로그인 조회 | `nas/user/show {service:"torrent"}` 첫 항목 | 4607526 | 번들 확인 |

## 프린터 (`Printer.tsx`)

| 메서드 | params | 근거 | 확신도 |
|---|---|---|---|
| `cupsd/config` 저장 | `{enable, remote, name}` | 3028637 CupsdConfig toJson | 번들 확인 |
| `cupsd/status` | 없음 → `"STARTED"\|"STOPPED"…` | 실측 STOPPED | 실측 |

- 프린터 장치 정보는 `usb/show` 의 `printer {maxspoolsize, spoolusage, status}`. spoolusage 단위를 몰라 사용량 막대는 넣지 않았다(maxspoolsize 는 MB — ko `printer_guide2`).
