#!/bin/sh
# 回帰ハーネス一式（静的 → ブラウザ）を回す。
# 使い方:  sh tools/regression/run.sh
# どのチェックで落ちても終了コード1。commit/push の前によく回すこと。
set -e
cd "$(dirname "$0")/../.."

echo "=== 1/2 static checks ==="
python3 tools/regression/static_checks.py

echo ""
echo "=== 2/2 browser smoke ==="
BASE="http://127.0.0.1:8765"
SRVPID=""
if ! curl -sf "$BASE/index.html" -o /dev/null 2>/dev/null; then
  echo "(starting local server on :8765)"
  python3 -m http.server 8765 >/tmp/kg-regression-server.log 2>&1 &
  SRVPID=$!
  trap '[ -n "$SRVPID" ] && kill $SRVPID 2>/dev/null || true' EXIT
  sleep 1
  # 初回起動はシート取得が入るので少し待つ
fi
python3 tools/regression/browser_smoke.py --base "$BASE"

echo ""
echo "REGRESSION: ALL PASS"
