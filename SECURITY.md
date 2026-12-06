# 보안 정책

이 프로젝트는 공유기 관리자 권한을 다룹니다. 보안 문제를 찾으셨다면 공개 이슈 대신 [비공개 보고](https://github.com/YangTaeyoung/iptime-console/security/advisories/new)로 알려 주세요.

## 범위

- 화면(`src/`)과 mcp 서버(`mcp/`)의 인증·토큰 처리, 자동 로그인, 프록시 설정(`deploy/`)
- 공유기 펌웨어 자체의 취약점은 이 저장소의 범위가 아닙니다. ipTIME(EFM Networks)에 직접 알려 주세요.

## 운영할 때

- 콘솔을 인터넷에 열 때는 반드시 접근 제어(Cloudflare Access 등)를 앞에 두세요.
- `mcp.env` 에는 공유기 관리자 계정이 들어갑니다. 저장소에 올리지 말고 파일 권한을 제한하세요.
- 설정 백업 파일(`mcp-data/backups`)에도 계정·암호가 들어 있습니다.
