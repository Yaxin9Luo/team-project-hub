#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${HUB_PORT:-8000}"
HOST="${HUB_HOST:-0.0.0.0}"
SITE_DIR="${HUB_SITE_DIR:-$SCRIPT_DIR/site}"
SERVICE_NAME="${HUB_SERVICE_NAME:-team-project-hub}"
PID_FILE="$SCRIPT_DIR/server.pid"
LOG_FILE="$SCRIPT_DIR/server.log"
ACTION="${1:-restart}"

pick_python() {
  local cand
  for cand in \
    "${HUB_PYTHON:-}" \
    "$(command -v python3 2>/dev/null || true)" \
    "$(command -v python 2>/dev/null || true)"; do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      echo "$cand"
      return 0
    fi
  done
  return 1
}

is_hub_pid() {
  local pid="$1"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null || return 1
  local cmdline
  cmdline="$(ps -p "$pid" -o args= 2>/dev/null || true)"
  case "$cmdline" in
    *remote_server.py*"--port ${PORT}"*|*remote_server.py*"--port=${PORT}"*)
      return 0
      ;;
  esac
  return 1
}

stop_server() {
  if [ -f "$PID_FILE" ]; then
    local old_pid
    old_pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if is_hub_pid "$old_pid"; then
      kill "$old_pid" 2>/dev/null || true
      for _ in $(seq 1 20); do
        if ! kill -0 "$old_pid" 2>/dev/null; then
          break
        fi
        sleep 0.2
      done
      if kill -0 "$old_pid" 2>/dev/null; then
        kill -9 "$old_pid" 2>/dev/null || true
      fi
    fi
    rm -f "$PID_FILE"
  fi
}

status_server() {
  if [ -f "$PID_FILE" ]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if is_hub_pid "$pid"; then
      echo "${SERVICE_NAME} is running (PID $pid) on port $PORT"
      return 0
    fi
  fi
  echo "${SERVICE_NAME} is stopped"
  return 1
}

start_server() {
  if status_server >/dev/null 2>&1; then
    status_server
    return 0
  fi

  local py
  py="$(pick_python)" || {
    echo "No suitable python3 binary found." >&2
    exit 1
  }

  if [ ! -f "$SITE_DIR/index.html" ]; then
    echo "error: missing $SITE_DIR/index.html" >&2
    exit 1
  fi

  cd "$SCRIPT_DIR"
  nohup "$py" "$SCRIPT_DIR/remote_server.py" \
    --host "$HOST" \
    --port "$PORT" \
    --site-dir "$SITE_DIR" \
    --service-name "$SERVICE_NAME" \
    </dev/null >>"$LOG_FILE" 2>&1 &
  local new_pid=$!
  echo "$new_pid" > "$PID_FILE"

  for _ in $(seq 1 40); do
    if curl -fsS --noproxy '*' "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
      local ip
      ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
      echo "${SERVICE_NAME} running (PID $new_pid, python=$py): http://${ip:-127.0.0.1}:${PORT}/"
      return 0
    fi
    if ! kill -0 "$new_pid" 2>/dev/null; then
      echo "${SERVICE_NAME} exited prematurely; tailing log:" >&2
      tail -n 30 "$LOG_FILE" >&2 || true
      exit 1
    fi
    sleep 0.5
  done

  echo "${SERVICE_NAME} failed health check within 20s; tailing log:" >&2
  tail -n 30 "$LOG_FILE" >&2 || true
  exit 1
}

case "$ACTION" in
  start)
    start_server
    ;;
  stop)
    stop_server
    echo "${SERVICE_NAME} stopped"
    ;;
  restart)
    stop_server
    start_server
    ;;
  status)
    status_server
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status}" >&2
    exit 2
    ;;
esac
