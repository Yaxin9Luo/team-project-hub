# Team Project Hub

> Git-first, zero-build engineering & research command center (`HTML + CSS + vanilla JS + inline SVG + YAML/Markdown`).
> Forkable, cloneable, offline-bundleable GitHub Template Repository for tracking project roadmaps, controlled experiment sweeps, Architecture Decision Records (ADRs), research ideas, living docs, and weekly sync digests.

[![CI](https://github.com/Yaxin9Luo/team-project-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Yaxin9Luo/team-project-hub/actions/workflows/ci.yml)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-blue.svg)
![Zero Node Build](https://img.shields.io/badge/frontend-vanilla%20IIFE%20%2B%20SVG-brightgreen.svg)
![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)

---

## Why Team Project Hub?

- **Git-first & offline-first**: All state lives in version-controlled YAML and Markdown files compiled into a single deterministic `web/data/board-data.json` snapshot. Zero database, zero external SaaS lock-in, zero npm or Node build chain.
- **Zero-dependency browser UI**: Plain HTML, CSS custom properties, classic IIFE JavaScript under `window.ProjectHub`, and crisp inline SVG charts. Works from `scripts/serve.py`, GitHub Pages, or a single self-contained offline HTML artifact.
- **7 integrated workspaces** (with bilingual English / Chinese UI strings built in):
  1. **Overview** — Hero phase card, active sprint stats, live readiness progress ring, factor-space summary, and next concrete actions.
  2. **Roadmap** — Milestone timeline, factor-space design matrix, candidate readiness badges, and stage invariants linked to live issue trackers.
  3. **Experiments** — Hypothesis-driven batch cards, multi-configuration comparison charts, control vs. candidate deltas, and verifiable run artifacts.
  4. **Decisions** — Chronological ADR ledger with context, rejected alternatives, and decision status filters.
  5. **Docs** — Categorized engineering & research doc index plus synced living-document metadata and drift alerts.
  6. **Ideas** — Research & engineering backlog scored by impact, effort, and maturity stage.
  7. **Weekly** — Curated weekly digests, key risks, blockers, and next-week priorities.
- **Presentation mode & full-text search**: Built-in slide deck overlay (`p` or button) for team reviews plus `Cmd/Ctrl + K` search across tasks, decisions, experiments, ideas, docs, and issues.
- **Dual-mode architecture**: Works standalone in its own repository **or** embedded as a `project-board/` subdirectory inside an existing project repository, syncing automatically with live Markdown checklists, issue ledgers, factor-space specs, and runner descriptors.

---

## 1-Minute Quick Start

Prerequisites: Python `3.11+` and [`uv`](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/Yaxin9Luo/team-project-hub.git
cd team-project-hub

# 1. Install Python dependencies (only PyYAML + dev tools)
uv sync

# 2. Compile curated YAML + live repo docs into web/data/board-data.json
uv run python scripts/sync_data.py

# 3. Start the local HTTP server (auto-opens browser on http://127.0.0.1:4173)
uv run python scripts/serve.py
```

### Verify Everything Locally

```bash
uv run python scripts/sync_data.py --check
uv run pytest -v
uv run ruff check .
uv run mypy scripts tests
uv run python scripts/build_static.py
```

---

## 5-Minute "Use This Template" Checklist

1. Click **Use this template → Create a new repository** on GitHub (or clone this repo).
2. Update project identity and repository sources in [`data/project.yaml`](data/project.yaml):
   - Change `project.title`, `project.subtitle`, `project.owner`, and `project.sources`.
   - Point `project.sources` at your own `TASKS.md`, plan doc, issue ledger, descriptor JSON, and factor-space specs (or leave them unset/absent to run purely on curated YAML).
3. Replace the sample **AtlasKV** entries with your team's real data across [`data/`](data/):
   - `data/project.yaml` — Hero header, phases, competencies, roadmap, system boundary, and source mappings
   - `data/decisions.yaml` — Architecture Decision Records (`DEC-xxx`)
   - `data/experiments.yaml` — Experimental batches, configurations, metrics, and checkpoints
   - `data/ideas.yaml` — Backlog ideas & hypotheses
   - `data/docs_curated.yaml` — Curated technical documents and external links
   - `data/weekly.yaml` — Weekly updates & presentation notes
4. Optionally replace or remove [`example_docs/`](example_docs/) and [`TASKS.md`](TASKS.md).
5. Regenerate the JSON snapshot and verify zero drift:

   ```bash
   uv run python scripts/sync_data.py
   uv run python scripts/sync_data.py --check
   uv run pytest -v
   ```

6. Scaffold a new experiment batch skeleton anytime with:

   ```bash
   uv run python scripts/sync_data.py --scaffold-batch /path/to/batch-dir
   ```

---

## Embedding Into an Existing Repository

Team Project Hub supports **dual-mode root resolution** (`resolve_repo_root` in [`scripts/sync_data.py`](scripts/sync_data.py)):

1. Copy this directory into your existing repository (for example, as `project-board/`):

   ```bash
   mkdir -p your-repo/project-board
   cp -R scripts web data tests pyproject.toml DATA_CONTRACT.md your-repo/project-board/
   ```

2. Because `HUB_ROOT/.git` is absent while `HUB_ROOT.parent/.git` exists, `sync_data.py` automatically treats the parent repository (`your-repo/`) as `repo_root`!
3. Alternatively, pass `--repo-root /path/to/repo` explicitly or configure `project.sources.repo_root` inside `data/project.yaml` (relative to the hub root or absolute).
4. Missing live repository files (`TASKS.md`, issue log, plan doc, factor spaces, descriptor) degrade gracefully—emitting structured warnings in `meta.warnings` rather than crashing—so you can adopt live syncing incrementally.

---

## Deployment & Sharing Options

### Option A: Offline Single-File HTML Bundle

Generate one standalone HTML file with inlined CSS, JS, and `board-data.json` that anyone can open directly via `file://` without a web server:

```bash
uv run python scripts/build_static.py
# Output: dist/team-project-hub.html
```

Or build an unbundled multi-file static site directory for static hosts / GitHub Pages:

```bash
uv run python scripts/build_static.py --site-dir dist/site
```

### Option B: GitHub Pages

Run `uv run python scripts/sync_data.py` followed by `uv run python scripts/build_static.py --site-dir _site` in GitHub Actions and publish `_site` to GitHub Pages, or serve `web/` directly (ensuring `web/data/board-data.json` is committed or generated during the Pages build).

### Option C: Persistent Remote Server Over SSH

Use [`scripts/remote_server.py`](scripts/remote_server.py) and the environment-configured shell helpers in [`scripts/`](scripts/):

```bash
export HUB_REMOTE_HOST="your-host.example.com"
export HUB_REMOTE_DIR="/opt/team-project-hub"
export HUB_PORT="8000"                  # optional (default: 8000)
export HUB_SERVICE_NAME="project-hub"   # optional (default: team-project-hub)

./scripts/deploy_ssh.sh
```

On the remote host:

- `./scripts/run_server.sh` runs in the foreground.
- `./scripts/keep_running.sh` starts a persistent background `nohup` process guarded by a PID lockfile.
- Both scripts fail loudly if `HUB_REMOTE_HOST` / `HUB_REMOTE_DIR` are unset when required—no hostnames or paths are hardcoded.

---

## Repository Structure

```text
team-project-hub/
├── .github/workflows/ci.yml   # GitHub Actions CI: sync --check, pytest, ruff, mypy, static build
├── DATA_CONTRACT.md           # Authoritative Schema v2 YAML & JSON contract
├── LICENSE                    # MIT License
├── README.md
├── TASKS.md                   # Sample live task checklist consumed by sync_data.py
├── data/                      # Curated YAML truth sources (sample project: AtlasKV)
│   ├── decisions.yaml
│   ├── docs_curated.yaml
│   ├── experiments.yaml
│   ├── ideas.yaml
│   ├── project.yaml
│   └── weekly.yaml
├── example_docs/              # Sample living Markdown & JSON specs demonstrating live sync
│   ├── ISSUES.md
│   ├── PLAN.md
│   ├── VISION.md
│   ├── factor_space_active.json
│   ├── factor_space_baseline.json
│   └── harness_descriptor.json
├── pyproject.toml             # Minimal Python >= 3.11 config (PyYAML + dev tools only)
├── scripts/
│   ├── build_static.py        # Offline single-HTML & static site builder + CDN/reference scanner
│   ├── deploy_ssh.sh          # Env-driven rsync/ssh deployment helper
│   ├── keep_running.sh        # Background daemon wrapper with PID management
│   ├── remote_server.py       # Stdlib HTTP server (/api/health, /api/sync)
│   ├── run_server.sh          # Foreground remote server runner
│   ├── serve.py               # Local dev HTTP server with POST /api/sync
│   └── sync_data.py           # Schema v2 YAML + live doc compiler, validator & batch scaffolder
├── tests/
│   ├── conftest.py
│   └── test_hub.py            # Comprehensive unit, HTTP, dual-mode, and static-bundle tests
└── web/
    ├── index.html             # Single-page app shell (zero external CDNs)
    ├── styles.css             # Design tokens & responsive layout
    ├── data/board-data.json   # Compiled deterministic snapshot served by UI & CI-checked
    └── js/
        ├── app.js             # Router, theme toggle, topbar controls
        ├── charts.js          # Inline SVG charts (progress rings, bar comparisons, matrix)
        ├── presentation.js    # Fullscreen presentation slide deck mode
        ├── search.js          # Cmd/Ctrl+K modal search across all entities
        ├── utils.js           # Formatting, escaping, DOM helpers under window.ProjectHub
        └── views/             # 7 view modules (overview, roadmap, experiments, decisions, docs, ideas, weekly)
```

---

## Contributing & Customization Notes

- Edit YAML files in `data/`, then run `uv run python scripts/sync_data.py` so `web/data/board-data.json` stays deterministic and passes `--check`.
- See [`DATA_CONTRACT.md`](DATA_CONTRACT.md) for the complete Schema v2 specification, field types, cross-reference validation rules, and CLI options.
- License: [MIT](LICENSE).
