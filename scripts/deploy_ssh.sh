#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HUB_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

REMOTE_HOST="${HUB_REMOTE_HOST:-}"
REMOTE_DIR="${HUB_REMOTE_DIR:-}"
PORT="${HUB_PORT:-8000}"
SERVICE_NAME="${HUB_SERVICE_NAME:-team-project-hub}"
STATIC_FILENAME="${HUB_STATIC_FILENAME:-${SERVICE_NAME}.html}"
SETUP_CRON="${HUB_SETUP_CRON:-1}"

if [ -z "$REMOTE_HOST" ] || [ -z "$REMOTE_DIR" ]; then
  cat >&2 <<'USAGE'
error: HUB_REMOTE_HOST and HUB_REMOTE_DIR must be set.

Example:
  HUB_REMOTE_HOST=my-dev-box \
  HUB_REMOTE_DIR=/opt/apps/team-project-hub \
  HUB_PORT=8000 \
  HUB_SERVICE_NAME=team-project-hub \
  bash scripts/deploy_ssh.sh
USAGE
  exit 2
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "[deploy] 1/5 syncing board-data.json..."
cd "$HUB_ROOT"
uv run python "$SCRIPT_DIR/sync_data.py"

echo "[deploy] 2/5 building synced site + offline single-file HTML snapshot..."
uv run python "$SCRIPT_DIR/build_static.py" \
  --skip-sync \
  --site-dir "$STAGE/site" \
  --out "$STAGE/site/$STATIC_FILENAME"

cp "$SCRIPT_DIR/remote_server.py" "$STAGE/remote_server.py"
cp "$SCRIPT_DIR/run_server.sh" "$STAGE/run_server.sh"
cp "$SCRIPT_DIR/keep_running.sh" "$STAGE/keep_running.sh"
chmod +x "$STAGE/run_server.sh" "$STAGE/keep_running.sh"

echo "[deploy] 3/5 ensuring remote directory on ${REMOTE_HOST}:${REMOTE_DIR}..."
ssh -o BatchMode=yes "$REMOTE_HOST" "mkdir -p '$REMOTE_DIR'"

echo "[deploy] 4/5 syncing deployment bundle via rsync..."
rsync -avz --delete \
  --exclude 'server.log' \
  --exclude 'server.pid' \
  --exclude 'keep-running.log' \
  --exclude '.DS_Store' \
  "$STAGE/" "${REMOTE_HOST}:${REMOTE_DIR}/"

echo "[deploy] 5/5 restarting remote server..."
REMOTE_IP="$(
  ssh -o BatchMode=yes "$REMOTE_HOST" "bash -s" -- "$REMOTE_DIR" "$PORT" "$SERVICE_NAME" "$SETUP_CRON" <<'EOF'
set -euo pipefail
REMOTE_DIR="$1"
PORT="$2"
SERVICE_NAME="$3"
SETUP_CRON="$4"

chmod +x "$REMOTE_DIR/run_server.sh" "$REMOTE_DIR/keep_running.sh"
HUB_PORT="$PORT" HUB_SERVICE_NAME="$SERVICE_NAME" bash "$REMOTE_DIR/run_server.sh" restart >&2

if [ "$SETUP_CRON" = "1" ] && command -v crontab >/dev/null 2>&1; then
  CRON_REBOOT="@reboot sleep 60; HUB_PORT=${PORT} HUB_SERVICE_NAME=${SERVICE_NAME} ${REMOTE_DIR}/keep_running.sh >> ${REMOTE_DIR}/keep-running.log 2>&1"
  CRON_POLL="*/5 * * * * HUB_PORT=${PORT} HUB_SERVICE_NAME=${SERVICE_NAME} ${REMOTE_DIR}/keep_running.sh >> ${REMOTE_DIR}/keep-running.log 2>&1"
  EXISTING="$(crontab -l 2>/dev/null || true)"
  FILTERED="$(printf '%s\n' "$EXISTING" | grep -v "${REMOTE_DIR}/keep_running.sh" || true)"
  {
    if [ -n "$FILTERED" ]; then
      printf '%s\n' "$FILTERED"
    fi
    printf '%s\n' "$CRON_REBOOT"
    printf '%s\n' "$CRON_POLL"
  } | crontab -
fi

hostname -I 2>/dev/null | awk '{print $1}' || true
EOF
)"

REMOTE_IP="$(printf '%s' "$REMOTE_IP" | tr -d '[:space:]')"
if [ -n "$REMOTE_IP" ]; then
  echo "[deploy] verifying health check: http://${REMOTE_IP}:${PORT}/api/health"
  curl -fsS --connect-timeout 5 --noproxy '*' "http://${REMOTE_IP}:${PORT}/api/health"
  echo
  echo "[deploy] live hub:          http://${REMOTE_IP}:${PORT}/"
  echo "[deploy] offline snapshot:  http://${REMOTE_IP}:${PORT}/${STATIC_FILENAME}"
fi
