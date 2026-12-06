#!/usr/bin/env bash
# Keep the Project Hub remote server running; suitable for @reboot and */5 cron jobs.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${HUB_PORT:-8000}"

if curl -fsS --noproxy '*' -m 5 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
  exit 0
fi

echo "$(date '+%F %T') health check failed on port ${PORT}; starting Project Hub"
exec "$SCRIPT_DIR/run_server.sh" start
