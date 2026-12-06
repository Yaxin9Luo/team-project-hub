"""Serve the Project Hub locally and re-sync its data on request.

* ``GET`` serves ``web/`` with ``Cache-Control: no-store``.
* ``POST /api/sync`` re-runs the data sync and answers
  ``{"ok": true, "synced_at": "...", "stats": {...}}``.

Usage::

    uv run python scripts/serve.py
    uv run python scripts/serve.py --host 127.0.0.1 --port 4173 --no-sync
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
from collections.abc import Sequence
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

_HUB_ROOT = Path(__file__).resolve().parents[1]
if str(_HUB_ROOT) not in sys.path:
    sys.path.insert(0, str(_HUB_ROOT))

from scripts.sync_data import BoardDataError, sync_board_data  # noqa: E402

WEB_DIR = _HUB_ROOT / "web"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = int(os.environ.get("HUB_PORT", "4173"))
SYNC_ENDPOINT = "/api/sync"

_SYNC_LOCK = threading.Lock()


class BoardRequestHandler(SimpleHTTPRequestHandler):
    """Static files without caching, plus the ``POST /api/sync`` endpoint."""

    repo_root: Path | None = None
    data_dir: Path | None = None
    data_out_path: Path | None = None
    quiet: bool = False

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        if not self.quiet:
            super().log_message(format, *args)

    def _send_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        if self.path.split("?", 1)[0].rstrip("/") != SYNC_ENDPOINT:
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "unknown endpoint"})
            return
        try:
            with _SYNC_LOCK:
                board = sync_board_data(
                    repo_root=self.repo_root,
                    out_path=self.data_out_path,
                    data_dir=self.data_dir,
                )
        except (BoardDataError, OSError, ValueError) as exc:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return
        payload = {
            "ok": True,
            "synced_at": board["meta"]["generated_at"],
            "stats": board["stats"],
        }
        self._send_json(HTTPStatus.OK, payload)


def make_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    *,
    web_dir: Path | None = None,
    repo_root: Path | None = None,
    data_dir: Path | None = None,
    data_out_path: Path | None = None,
    quiet: bool = False,
) -> ThreadingHTTPServer:
    """Create the board server without starting it; ``port=0`` picks a free port."""
    directory = web_dir or WEB_DIR
    directory.mkdir(parents=True, exist_ok=True)
    handler_class = type(
        "ConfiguredBoardRequestHandler",
        (BoardRequestHandler,),
        {
            "repo_root": repo_root,
            "data_dir": data_dir,
            "data_out_path": data_out_path,
            "quiet": quiet,
        },
    )
    handler = partial(handler_class, directory=str(directory))
    return ThreadingHTTPServer((host, port), handler)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Serve the Team Project Hub locally.")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--repo-root", type=Path, default=None)
    parser.add_argument("--data-dir", type=Path, default=None)
    parser.add_argument("--no-sync", action="store_true", help="do not sync data on startup")
    args = parser.parse_args(argv)
    if not args.no_sync:
        try:
            board = sync_board_data(repo_root=args.repo_root, data_dir=args.data_dir)
        except (BoardDataError, OSError, ValueError) as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 1
        print(f"synced board data at {board['meta']['generated_at']}", flush=True)
    try:
        server = make_server(
            args.host,
            args.port,
            repo_root=args.repo_root,
            data_dir=args.data_dir,
        )
    except OSError as exc:
        print(f"error: cannot listen on {args.host}:{args.port}: {exc}", file=sys.stderr)
        return 1
    if not (WEB_DIR / "index.html").is_file():
        print("note: web/index.html does not exist yet; serving directory listing", flush=True)
    url = f"http://{args.host}:{server.server_address[1]}/"
    print(f"serving {WEB_DIR} at {url} (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
