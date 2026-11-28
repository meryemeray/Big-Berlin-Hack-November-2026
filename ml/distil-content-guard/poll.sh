#!/usr/bin/env bash
set -euo pipefail
group=$1
id=$2
field=status
if [ "$group" = "deployment" ]; then
  field=deployment_status
fi
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
  status=$(/Users/mnirwan/.local/bin/distil "$group" status --output json "$id" 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('$field',''))" 2>/dev/null || true)
  echo "[attempt $attempt] $group $id -> ${status:-unknown}"
  case "$status" in
    JOB_SUCCESS) exit 0 ;;
    JOB_FAILURE|JOB_STOPPED) exit 1 ;;
  esac
  sleep 40
done
echo "${status:-unknown}: still running after 8 minutes"
exit 2
