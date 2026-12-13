#!/usr/bin/env bash
set -euo pipefail

scratch=$(mktemp -d)
worker_pid=
cleanup() {
  if [[ -n "$worker_pid" ]]; then
    kill "$worker_pid" 2>/dev/null || true
    wait "$worker_pid" 2>/dev/null || true
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT

export CI=true WRANGLER_SEND_METRICS=false CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false
export FIRST_ADMIN_SECRET
FIRST_ADMIN_SECRET=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')
wrangler=node_modules/.bin/wrangler
port=$(node -e '
  const server = require("node:net").createServer();
  server.listen(Number(process.env.XBRAIN_BROWSER_PORT ?? 0), "127.0.0.1", () => {
    console.log(server.address().port);
    server.close();
  });
')
export XBRAIN_BROWSER_ORIGIN="http://127.0.0.1:$port"
touch "$scratch/empty.env"

if ! "$wrangler" d1 migrations apply DB --local --persist-to "$scratch" >"$scratch/migrations.log" 2>&1; then
  cat "$scratch/migrations.log"
  exit 1
fi
"$wrangler" dev --local --ip 127.0.0.1 --port "$port" --inspector-port 0 \
  --persist-to "$scratch" --env-file "$scratch/empty.env" --var "FIRST_ADMIN_SECRET:$FIRST_ADMIN_SECRET" >"$scratch/worker.log" 2>&1 &
worker_pid=$!

for ((attempt = 0; attempt < 30; attempt++)); do
  if ! kill -0 "$worker_pid" 2>/dev/null; then
    cat "$scratch/worker.log"
    exit 1
  fi
  if curl --silent --fail --max-time 1 "$XBRAIN_BROWSER_ORIGIN/api/health" >/dev/null; then
    tests=("$@")
    if (( ${#tests[@]} == 0 )); then
      node --import tsx --test --test-name-pattern='a guest reload recovers from interrupted' \
        scripts/qa/browser/test-session-restore-browser.ts
      tests=(scripts/qa/browser/test-{startup,meeting-projector,shop-reload,office-menu}-browser.ts)
    fi
    if node --import tsx --test --test-concurrency=1 "${tests[@]}"; then
      exit 0
    fi
    tail -60 "$scratch/worker.log"
    exit 1
  fi
  sleep 1
done
cat "$scratch/worker.log"
exit 1
