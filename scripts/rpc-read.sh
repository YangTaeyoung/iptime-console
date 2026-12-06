#!/usr/bin/env bash
# 개발 프록시(localhost:5181)를 거쳐 공유기 조회 메서드만 호출한다.
# 사용: scripts/rpc-read.sh <method> [params-json]
set -euo pipefail
method="${1:?method}"
params="${2:-}"
deny='(^admin/|^config/|^session/(login|logout)|^reboot/|^firmware/upgrade|/(add|del|set|clear|start|stop|now|update|new|reset|restore|backup|signal|connect|disconnect|flush|download|apply|mount|umount|remove|change|resume|suspend|delall|gen|policy|enroll|cancel|beep|expire|scan|send|enable)$|^conn/ctrl$|^wl/operation$|^wan/heartbeat$)'
if [[ "$method" =~ $deny ]]; then
  echo "refused: $method looks like a write" >&2
  exit 2
fi
if [[ -n "$params" && "$method" =~ /config$ && ! "$params" =~ ^\"[a-z0-9_]+\"$ ]]; then
  echo "refused: object params on */config is a write" >&2
  exit 2
fi
if [[ -n "$params" ]]; then body="{\"method\":\"$method\",\"params\":$params}"; else body="{\"method\":\"$method\"}"; fi
curl -sS -m 20 -X POST http://localhost:5181/cgi/service.cgi -H 'content-type: application/json' -d "$body"
echo
