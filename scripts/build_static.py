"""Bundle the Project Hub frontend into one self-contained, offline HTML file.

The bundler reads ``web/index.html``, inlines every local stylesheet and script in their
original order, and injects the board data as ``window.__BOARD_DATA__`` right before the
first local script, together with ``window.__BOARD_MODE__ = "static"``. The result opens
from ``file://`` with no server and no network.

Usage::

    uv run python scripts/build_static.py
    uv run python scripts/build_static.py --out /tmp/team-project-hub.html --skip-sync
    uv run python scripts/build_static.py --site-dir /tmp/hub-site
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from collections.abc import Sequence
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

_HUB_ROOT = Path(__file__).resolve().parents[1]
if str(_HUB_ROOT) not in sys.path:
    sys.path.insert(0, str(_HUB_ROOT))

from scripts.sync_data import BoardDataError, sync_board_data  # noqa: E402

WEB_DIR = _HUB_ROOT / "web"
DEFAULT_DATA_PATH = WEB_DIR / "data" / "board-data.json"
DEFAULT_OUT_PATH = _HUB_ROOT / "dist" / "team-project-hub.html"
DATA_SCRIPT_ID = "board-data"
SITE_IGNORED = (".DS_Store",)

_LINK_TAG_RE = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_SCRIPT_TAG_RE = re.compile(
    r"<script\b(?P<attrs>[^>]*)>(?P<body>.*?)</script\s*>", re.IGNORECASE | re.DOTALL
)
_ATTR_RE = re.compile(
    r"""(?P<name>[A-Za-z_:][-\w:.]*)(?:\s*=\s*(?:"(?P<dq>[^"]*)"|'(?P<sq>[^']*)'|(?P<bare>[^\s>]+)))?"""
)
_CSS_URL_RE = re.compile(r"""url\(\s*['"]?(?P<target>[^'")]+)['"]?\s*\)""", re.IGNORECASE)
_CSS_IMPORT_RE = re.compile(r"@import\b", re.IGNORECASE)
_END_STYLE_RE = re.compile(r"</(?=style)", re.IGNORECASE)
_END_SCRIPT_RE = re.compile(r"</(?=script)", re.IGNORECASE)
_BODY_CLOSE_RE = re.compile(r"</body\s*>", re.IGNORECASE)
_EXTERNAL_PREFIXES = ("http://", "https://", "//")
_INLINE_URL_PREFIXES = ("data:", "#")


class StaticBuildError(RuntimeError):
    """The frontend cannot be turned into one self-contained file."""


def _attributes(tag_source: str) -> dict[str, str]:
    """Parse the attributes of one start tag."""
    inner = re.sub(r"^<\s*[A-Za-z]+", "", tag_source).rstrip(">").rstrip("/")
    attributes: dict[str, str] = {}
    for match in _ATTR_RE.finditer(inner):
        value = match["dq"] if match["dq"] is not None else match["sq"]
        if value is None:
            value = match["bare"] or ""
        attributes[match["name"].lower()] = value
    return attributes


def _is_external(reference: str) -> bool:
    return reference.strip().lower().startswith(_EXTERNAL_PREFIXES)


def _read_local(web_dir: Path, reference: str, kind: str) -> str:
    """Read a file referenced from ``index.html``, refusing anything outside ``web_dir``."""
    clean = reference.split("?", 1)[0].split("#", 1)[0]
    root = web_dir.resolve()
    target = (root / clean.lstrip("/")).resolve()
    if not target.is_relative_to(root):
        raise StaticBuildError(f"{kind} {reference!r} points outside {web_dir}")
    try:
        return target.read_text(encoding="utf-8")
    except OSError as exc:
        raise StaticBuildError(f"{kind} {reference!r} cannot be read: {exc}") from exc


def escape_inline_script(source: str) -> str:
    """Make JavaScript source safe inside an inline ``<script>`` element."""
    return _END_SCRIPT_RE.sub("<\\\\/", source).replace("<!--", "<\\!--")


def serialize_board_data(data: Any) -> str:
    """Serialize board data as a JavaScript expression safe inside ``<script>``."""
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    text = text.replace("</", "<\\/").replace("<!--", "\\u003c!--")
    return text.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def _data_script(data: Any) -> str:
    payload = serialize_board_data(data)
    return (
        f'<script id="{DATA_SCRIPT_ID}">'
        f'window.__BOARD_DATA__ = {payload}; window.__BOARD_MODE__ = "static";'
        "</script>"
    )


def _inline_stylesheets(html: str, web_dir: Path) -> str:
    def replace(match: re.Match[str]) -> str:
        tag = match.group(0)
        attributes = _attributes(tag)
        if "stylesheet" not in attributes.get("rel", "").lower().split():
            return tag
        href = attributes.get("href", "")
        if not href:
            return tag
        if _is_external(href):
            raise StaticBuildError(f"external stylesheet is not allowed offline: {href}")
        css = _read_local(web_dir, href, "stylesheet")
        if _CSS_IMPORT_RE.search(css):
            raise StaticBuildError(f"{href} uses @import, which a single-file bundle cannot hold")
        for url in _CSS_URL_RE.finditer(css):
            target = url["target"].strip()
            if not target.lower().startswith(_INLINE_URL_PREFIXES):
                raise StaticBuildError(
                    f"{href} references {target!r} with url(); only data: URIs can be bundled"
                )
        safe_css = _END_STYLE_RE.sub(r"<\/", css)
        return f'<style data-source="{href}">\n{safe_css}\n</style>'

    return _LINK_TAG_RE.sub(replace, html)


def _inline_scripts(html: str, web_dir: Path, data_script: str) -> tuple[str, bool]:
    injected = False

    def replace(match: re.Match[str]) -> str:
        nonlocal injected
        attributes = _attributes(f"<script{match['attrs']}>")
        src = attributes.get("src")
        if src is None:
            return match.group(0)
        if _is_external(src):
            raise StaticBuildError(f"external script is not allowed offline: {src}")
        if attributes.get("type", "").lower() == "module":
            raise StaticBuildError(f"{src} is an ES module; the board uses classic scripts only")
        body = escape_inline_script(_read_local(web_dir, src, "script"))
        inline = f'<script data-source="{src}">\n{body}\n</script>'
        if injected:
            return inline
        injected = True
        return f"{data_script}\n{inline}"

    return _SCRIPT_TAG_RE.sub(replace, html), injected


class _ReferenceScanner(HTMLParser):
    """Collects the stylesheet links and script sources left in a finished bundle."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stylesheet_hrefs: list[str] = []
        self.script_srcs: list[str] = []
        self.inline_scripts = 0
        self.inline_styles = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {name: value or "" for name, value in attrs}
        if tag == "link" and "stylesheet" in values.get("rel", "").lower().split():
            self.stylesheet_hrefs.append(values.get("href", ""))
        elif tag == "script":
            if "src" in values:
                self.script_srcs.append(values["src"])
            else:
                self.inline_scripts += 1
        elif tag == "style":
            self.inline_styles += 1

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)


def scan_references(html: str) -> dict[str, Any]:
    """Report the stylesheet / script references and inline element counts of a document."""
    scanner = _ReferenceScanner()
    scanner.feed(html)
    scanner.close()
    return {
        "stylesheet_hrefs": scanner.stylesheet_hrefs,
        "script_srcs": scanner.script_srcs,
        "inline_scripts": scanner.inline_scripts,
        "inline_styles": scanner.inline_styles,
    }


def validate_bundle(html: str) -> None:
    """Raise ``StaticBuildError`` unless ``html`` is self-contained."""
    references = scan_references(html)
    leftovers = [f"stylesheet {href!r}" for href in references["stylesheet_hrefs"]]
    leftovers.extend(f"script {src!r}" for src in references["script_srcs"])
    if leftovers:
        raise StaticBuildError(f"bundle still references: {', '.join(leftovers)}")
    if "window.__BOARD_DATA__" not in html:
        raise StaticBuildError("bundle does not define window.__BOARD_DATA__")


def copy_site(web_dir: Path, data_path: Path, site_dir: Path) -> Path:
    """Copy the multi-file site (``web_dir`` plus ``board-data.json``) into ``site_dir``."""
    source = web_dir.resolve()
    target = site_dir.resolve()
    if target == source or target.is_relative_to(source) or source.is_relative_to(target):
        raise StaticBuildError(f"--site-dir must not overlap the web directory: {site_dir}")
    ignore = shutil.ignore_patterns(*SITE_IGNORED)
    shutil.copytree(source, target, ignore=ignore, dirs_exist_ok=True)
    data_target = target / "data" / "board-data.json"
    data_target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(data_path, data_target)
    return target


def build_static_bundle(
    web_dir: Path, data_path: Path, out_path: Path, site_dir: Path | None = None
) -> Path:
    """Write one self-contained HTML file for ``web_dir`` and return its path."""
    index_path = web_dir / "index.html"
    if not index_path.is_file():
        raise StaticBuildError(f"{index_path} does not exist")
    try:
        data = json.loads(data_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise StaticBuildError(f"board data {data_path} cannot be read: {exc}") from exc
    html = index_path.read_text(encoding="utf-8")
    data_script = _data_script(data)
    html = _inline_stylesheets(html, web_dir)
    html, injected = _inline_scripts(html, web_dir, data_script)
    if not injected:
        body_close = _BODY_CLOSE_RE.search(html)
        position = body_close.start() if body_close else len(html)
        html = f"{html[:position]}{data_script}\n{html[position:]}"
    validate_bundle(html)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    if site_dir is not None:
        copy_site(web_dir, data_path, site_dir)
    return out_path


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Bundle web/ into one self-contained offline HTML file."
    )
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH, help="output HTML path")
    parser.add_argument(
        "--site-dir", type=Path, default=None, help="also copy the multi-file site here"
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="override repository root")
    parser.add_argument("--data-dir", type=Path, default=None, help="override data YAML dir")
    parser.add_argument(
        "--skip-sync", action="store_true", help="bundle the existing board-data.json as is"
    )
    args = parser.parse_args(argv)
    try:
        if not args.skip_sync:
            sync_board_data(
                repo_root=args.repo_root, out_path=DEFAULT_DATA_PATH, data_dir=args.data_dir
            )
        out_path = build_static_bundle(WEB_DIR, DEFAULT_DATA_PATH, args.out, args.site_dir)
    except (BoardDataError, StaticBuildError, OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(f"wrote {out_path} ({out_path.stat().st_size:,} bytes)")
    if args.site_dir is not None:
        print(f"copied site to {args.site_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
