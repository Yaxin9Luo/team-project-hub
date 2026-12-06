"""Lightweight stdlib-only HTTP server for persistent remote hosting of the Project Hub.

Designed for deployment onto any Linux/macOS host where only standard Python 3.8+ is
guaranteed and no repository checkout or ``PyYAML`` is needed at runtime.

* ``GET`` serves the synced static site directory with ``Cache-Control: no-store``.
* ``GET /api/health`` reports service readiness and current ``board-data.json`` metadata.
* ``POST /api/sync`` reloads ``<site_dir>/data/board-data.json`` and returns the latest stats.

Usage::

    python3 remote_server.py --host 0.0.0.0 --port 8000 --site-dir ./site
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Sequence
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

_HERE = Path(__file__).resolve().parent
DEFAULT_HOST = os.environ.get("HUB_HOST", "0.0.0.0")
DEFAULT_PORT = int(os.environ.get("HUB_PORT", "8000"))
DEFAULT_SITE_DIR = _HERE / "site"
DEFAULT_SERVICE_NAME = os.environ.get("HUB_SERVICE_NAME", "team-project-hub")
HEALTH_ENDPOINT = "/api/health"
SYNC_ENDPOINT = "/api/sync"


def _read_board_summary(site_dir: Path) -> tuple[str | None, dict[str, Any], str | None]:
    """Read ``synced_at``, ``stats``, and optional project slug from ``board-data.json``."""
    data_path = site_dir / "data" / "board-data.json"
    if not data_path.is_file():
        return None, {}, None
    payload = json.loads(data_path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("board-data.json must contain a JSON object")
    meta = payload.get("meta")
    synced_at = meta.get("generated_at") if isinstance(meta, dict) else None
    stats = payload.get("stats")
    project = payload.get("project")
    slug = project.get("slug") if isinstance(project, dict) else None
    return (
        synced_at if isinstance(synced_at, str) else None,
        stats if isinstance(stats, dict) else {},
        slug if isinstance(slug, str) and slug.strip() else None,
    )


class RemoteBoardHandler(SimpleHTTPRequestHandler):
    """Static site handler with no-store caching plus ``/api/health`` and ``/api/sync``."""

    site_dir: Path = DEFAULT_SITE_DIR
    service_name: str = DEFAULT_SERVICE_NAME
    quiet: bool = False

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        if not self.quiet:
            super().log_message(format, *args)

    def _send_json(
        self, status: HTTPStatus, payload: dict[str, Any], *, head_only: bool = False
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _handle_health(self, *, head_only: bool = False) -> None:
        try:
            synced_at, stats, slug = _read_board_summary(self.site_dir)
        except (OSError, ValueError) as exc:
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"ok": False, "service": self.service_name, "error": str(exc)},
                head_only=head_only,
            )
            return
        self._send_json(
            HTTPStatus.OK,
            {
                "ok": True,
                "service": self.service_name or slug or "team-project-hub",
                "synced_at": synced_at,
                "stats": stats,
            },
            head_only=head_only,
        )

    def do_HEAD(self) -> None:
        if self.path.split("?", 1)[0].rstrip("/") == HEALTH_ENDPOINT:
            self._handle_health(head_only=True)
            return
        super().do_HEAD()

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0].rstrip("/") == HEALTH_ENDPOINT:
            self._handle_health()
            return
        super().do_GET()

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        if self.path.split("?", 1)[0].rstrip("/") != SYNC_ENDPOINT:
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "unknown endpoint"})
            return
        try:
            synced_at, stats, _slug = _read_board_summary(self.site_dir)
        except (OSError, ValueError) as exc:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return
        self._send_json(
            HTTPStatus.OK,
            {
                "ok": True,
                "mode": "remote",
                "synced_at": synced_at,
                "stats": stats,
            },
        )


def make_remote_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    *,
    site_dir: Path | None = None,
    service_name: str = DEFAULT_SERVICE_NAME,
    quiet: bool = False,
) -> ThreadingHTTPServer:
    """Create the remote static Project Hub server; ``port=0`` selects a free port."""
    directory = (site_dir or DEFAULT_SITE_DIR).resolve()
    directory.mkdir(parents=True, exist_ok=True)
    handler_class = type(
        "ConfiguredRemoteBoardHandler",
        (RemoteBoardHandler,),
        {"site_dir": directory, "service_name": service_name, "quiet": quiet},
    )
    handler = partial(handler_class, directory=str(directory))
    return ThreadingHTTPServer((host, port), handler)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Serve the deployed Project Hub static site."
    )
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--site-dir", type=Path, default=DEFAULT_SITE_DIR)
    parser.add_argument("--service-name", default=DEFAULT_SERVICE_NAME)
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)
    try:
        server = make_remote_server(
            args.host,
            args.port,
            site_dir=args.site_dir,
            service_name=args.service_name,
            quiet=args.quiet,
        )
    except OSError as exc:
        print(f"error: cannot listen on {args.host}:{args.port}: {exc}", file=sys.stderr)
        return 1
    url = f"http://{args.host}:{server.server_address[1]}/"
    print(f"serving {args.site_dir.resolve()} at {url} (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
