# Data Contract (Schema v2)

`web/data/board-data.json` is the single compiled snapshot consumed by the Team Project Hub UI (`web/js/`), offline bundle builder (`scripts/build_static.py`), and HTTP servers (`scripts/serve.py`, `scripts/remote_server.py`).

It is deterministically compiled by `scripts/sync_data.py` from:

1. **Curated YAML truth sources** under `data/` (edited in Git by humans or agents):
   - `data/project.yaml`
   - `data/decisions.yaml`
   - `data/experiments.yaml`
   - `data/ideas.yaml`
   - `data/weekly.yaml`
   - `data/docs_curated.yaml`
2. **Optional live repository artifacts** discovered relative to `repo_root` (parsed read-only, degrading gracefully with `meta.warnings` entries when absent):
   - Task readiness checklist (`TASKS.md` by default)
   - Issue ledger (`docs/issues.md` or `example_docs/ISSUES.md` by default)
   - Stage plan doc (`docs/plan.md` or `example_docs/PLAN.md` by default)
   - Factor-space specs (`factor_spaces/*.json` or configured files under `project.sources`)
   - Public runner/harness descriptor JSON (`harness/harness.json` or `example_docs/harness_descriptor.json` by default)
   - Live Markdown metadata (heading, word/line counts, clean/modified/untracked git status) for files listed in `docs_curated.yaml`

---

## 1. CLI & Sync Semantics (`scripts/sync_data.py`)

```text
uv run python scripts/sync_data.py [options]
```

| Flag | Default | Purpose |
| :--- | :--- | :--- |
| `--repo-root PATH` | Auto-resolved | Explicit repository root for resolving live Markdown/JSON paths |
| `--data-dir PATH` | `data/` | Directory containing the 6 curated YAML files |
| `--out PATH` | `web/data/board-data.json` | Output JSON path (parent directory created automatically) |
| `--check` | `false` | Validate YAML + cross-references + assert compiled JSON equals the file at `--out` |
| `--scaffold-batch DIR` | `none` | Print a starter `experiments.yaml` batch block from an external batch directory |

### Dual-Mode `repo_root` Resolution (`resolve_repo_root`)

`resolve_repo_root(hub_root, data_dir, explicit_root)` chooses the live repository root in strict priority order:

1. `--repo-root` CLI argument (if supplied).
2. `project.sources.repo_root` inside `data/project.yaml` (resolved relative to `HUB_ROOT` if relative).
3. **Standalone mode**: `HUB_ROOT` itself when `HUB_ROOT/.git` exists.
4. **Embedded subdirectory mode**: `HUB_ROOT.parent` when `HUB_ROOT/.git` does not exist and `HUB_ROOT.parent/.git` exists.
5. Fallback to `HUB_ROOT`.

### Deterministic `--check` Semantics

During `--check`, volatile host/time fields (`meta.generated_at`, `meta.repo_root`, `meta.git`, `docs[].last_modified`, `docs[].git_status`) are normalized away so `uv run python scripts/sync_data.py --check` stays idempotent across environments and CI runs.

---

## 2. Curated YAML Contracts (`data/*.yaml`)

### 2.1 `data/project.yaml`

Top-level keys:

| Key | Type | Notes |
| :--- | :--- | :--- |
| `title`, `subtitle`, `mission` | `string` | Required identity strings shown in topbar & Overview hero |
| `current_focus` | `object` | `{phase, summary, next_actions: string[]}` (supports `_zh` companions) |
| `sources` | `object` | Optional path overrides: `repo_root`, `tasks_path`, `issue_log_path`, `plan_path`, `factor_spaces_dir`, `factor_spaces`, `descriptor_path` |
| `research_question` | `object` | `statement`, optional `statement_zh`, `matched_budgets`, `controls`, `benchmark: {name, repo, branches, task_count, horizon_hours, judge}` |
| `system_boundary` | `object` | Optional boundary contract `{summary, hub_owns, external_owns, rule}` |
| `mechanism_axes` | `list[object]` | Core experimental axes (`id`, `index`, `title`, `title_zh`, `dimension`, `question`, `factor_axes`, `stage0_contrasts`, `future_levels`, `spec_docs`) |
| `starter_options` | `list[object]` | Optional starter templates (`id`, `label`, `title`, `summary`, `components`, `rationale`) |
| `doc_sync` | `object` | Optional external doc metadata (`title`, `url`, `step_version`, `synced_on`, `source_doc`) |
| `naming` | `object` | Optional naming table (`status`, `note`, `candidates: [{rank, name, repo_slug, rationale, recommendation}]`) |
| `roadmap` | `list[object]` | Milestone phases (`id`, `label`, `title`, `status`, `entry_gate`, `summary`, `stages`, optional `spec_doc`, optional `invariants`) |
| `competencies` | `list[object]` | Core capability pillars (`id`, `title`, `how`, `artifacts`, `related_phase`) |

Enum values:

- `roadmap[].status`, `roadmap[].stages[].status`: `active | planned | done | deferred`

---

### 2.2 `data/decisions.yaml`

Top-level key: `decisions: list[object]`.

Each ADR object requires:

- `id` (`string`, unique)
- `title`, `date`, `milestone`, `category`, `owner`, `context`, `decision`, `rationale`
- `status`: `accepted | active | superseded`
- `consequences` (`list[string]`)
- `references` (`list[string]`; repository paths are checked for existence and emit warnings if missing; external URLs and `~/...` home paths are preserved verbatim without disk checks)

---

### 2.3 `data/experiments.yaml`

Top-level keys:

| Key | Type | Purpose |
| :--- | :--- | :--- |
| `external_anchors` | `object` | Optional external reference leaderboard / baseline anchor set |
| `planned_sweeps` | `list[object]` | Planned, running, or completed structured factor sweeps |
| `batches` | `list[object]` | Concrete execution batches with full metrics & per-item matrix |

#### Terminology & Identifier Discipline

- Experimental comparison units are always called **strategies** / **cells** / **configurations** / **candidates** / **controls** (`strategies[]`, `cells[]`, `candidate_id`). Never introduce vague anatomical slang for test groups.
- Every `strategies[].backend_id` (if set) and `batches[].backend_id` (if set) is validated against the loaded `harness_descriptor.backend_id` when a descriptor is present.
- Every `planned_sweeps[].factor_space` (if set) is cross-checked against loaded `factor_spaces[].name`.
- Every `verification_checks[].issue_refs` entry is cross-checked against issue IDs parsed from the live issue ledger when an issue ledger exists.

#### `batches[]` Key Structure

Each batch includes:

- Metadata: `id`, `title`, `lifecycle` (`active | archive`), `milestone`, `date`, `phase`, `task_set`, `task_id`, `task_revision`, `model`, `route`, `reasoning_effort`, `replicates`, `max_concurrency`, `total_batch_seconds`, `fixed_controls`, `caveats`, `external_paths` (`batch_dir`, `analysis_html`, `analysis_md`)
- `summary_kpis`: headline KPI cards (`label`, `value`, optional `delta` / `note`)
- `strategies`: ordered list of evaluated configurations (`candidate_id`, `revision_id`, `run_id`, `topic`, `axis_label`, `factors`, `score`, `passed_items`, `total_items`, `sim_passed`, `sim_total`, `browser_passed`, `browser_total`, `turns`, `tool_calls`, `reported_errors`, `strict_errors`, `prompt_tokens`, `cached_tokens`, `uncached_tokens`, `completion_tokens`, `peak_context_tokens`, `cache_hit_rate`, `wall_seconds`, `api_seconds`, `local_seconds`, `median_ttft_ms`, `median_call_ms`, `pareto_frontier`, `notes`, optional `is_control`)
- `matrix_items`: per-item pass/fail breakdown (`item_id`, `category`, `results: {<candidate_id>: pass|fail}`, `has_divergence`)
- `root_causes`: divergence root-cause cards (`id`, `title`, `item_ids`, `failed_strategies`, `passed_strategies`, `error_message`, `mechanism`, `insight`)
- `visual_review`, `key_takeaways`: narrative summaries

---

### 2.4 `data/ideas.yaml`

Top-level key: `ideas: list[object]`.

- `id`, `title`, `phase`, `track`, `proposer`, `updated`, `hypothesis`, `design_sketch`
- `priority`: `P0 | P1 | P2`
- `status`: `discussing | ready | consensus | backlog`
- `tags`, `open_questions` (`list[string]`)
- `discussions` (`list[{author, date, note}]`)

---

### 2.5 `data/weekly.yaml`

Top-level key: `weeks: list[object]` sorted newest-first, each containing `id`, `date`, `title`, `headline`, optional `kind` (`digest | pivot`), `kpis`, `completed_this_week`, `top_findings`, `decisions_and_transfers`, `blockers_and_risks`, `discussion_topics`, `next_week_plan`, `speaker_notes`.

---

### 2.6 `data/docs_curated.yaml`

Top-level keys:

- `docs`: repository doc index items (`path`, `category`, `audience`, `status`: `active | planned | living | archived`, `track`, `summary`, `order`, `recommended_start`)
- `external_links`: non-repo links (`id`, `title`, `url`, `kind`, `summary`, `order`, `recommended_start`)

---

## 3. Compiled Snapshot (`web/data/board-data.json`)

Top-level keys produced by `build_board_data`:

| Key | Description |
| :--- | :--- |
| `meta` | `schema_version` (`2`), `generated_at`, `generator`, `repo_name`, `repo_root`, `git`, `sources`, `warnings` (`list[string]`) |
| `project` | Normalized project identity, mission, current focus, research question, system boundary, mechanism axes, starter options, `doc_sync`, `naming` |
| `roadmap` | Phases with stages & invariants |
| `competencies` | Engineering/research capability pillars |
| `factor_space` | Primary active factor space (or `null` when none exist), including 64-char SHA-256 `space_id`, `axes`, `constraints`, `axis_count`, `full_factorial_cells`, `oat_cells` |
| `factor_spaces` | All loaded factor spaces sorted consistently |
| `plan_doc` | Parsed live stage plan summary (`empty` fallback object when absent) |
| `harness_descriptor` | Parsed descriptor metadata (`{}` when absent) |
| `tasks` | Parsed checklist stats (`totals: {completed, open, total, progress_pct}`, `sections`, `open_items`, `open_gate_items`) |
| `decisions` | Validated ADRs |
| `experiments` | `{batches, external_anchors, planned_sweeps}` plus computed `matrix_summary` on each batch |
| `docs` | Curated docs enriched with live repo title, line/word counts, `exists`, and `git_status` |
| `external_links` | Sorted external documentation links |
| `issue_ledger` | Parsed issue tracker (`counts: {total, fixed, local_fix, open}`, `items`, `missing_details`, `missing_rows`) |
| `ideas` | Validated backlog ideas |
| `weekly` | `{weeks, latest_week_id}` |
| `stats` | Aggregated KPI summaries (`tasks`, `issues`, `decisions`, `ideas`, `experiments`, `docs`, `factor_space`, `factor_spaces`, `weekly`, `roadmap`) |
