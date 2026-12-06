"""Build ``board-data.json`` for the Team Project Hub.

Two kinds of input are merged into one JSON document:

* curated YAML under ``data/`` (maintained in Git by the team), and
* optional live documents from the repository (checklist ``TASKS.md``, issue ledger,
  architecture plan, factor spaces, harness descriptor, and curated Markdown docs),
  which are parsed read-only and degrade gracefully when absent.

The JSON schema is documented in ``DATA_CONTRACT.md``.

Usage::

    uv run python scripts/sync_data.py
    uv run python scripts/sync_data.py --check
    uv run python scripts/sync_data.py --repo-root /path/to/repo --out /tmp/board-data.json
    uv run python scripts/sync_data.py --scaffold-batch /path/to/external_batch_dir
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

HUB_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = HUB_ROOT / "data"
DEFAULT_OUT_PATH = HUB_ROOT / "web" / "data" / "board-data.json"
SCHEMA_VERSION = 2

DEFAULT_TASKS_PATH = "TASKS.md"
DEFAULT_ISSUE_LOG_PATHS = ("docs/issues.md", "example_docs/ISSUES.md")
DEFAULT_PLAN_PATHS = ("docs/plan.md", "example_docs/PLAN.md")
DEFAULT_FACTOR_SPACES_DIR = "factor_spaces"
DEFAULT_DESCRIPTOR_PATHS = ("harness/harness.json", "example_docs/harness_descriptor.json")

CURATED_FILES = (
    "project.yaml",
    "decisions.yaml",
    "experiments.yaml",
    "ideas.yaml",
    "weekly.yaml",
    "docs_curated.yaml",
)

DECISION_STATUSES = ("accepted", "active", "superseded")
IDEA_STATUSES = ("discussing", "ready", "consensus", "backlog")
IDEA_PRIORITIES = ("P0", "P1", "P2")
ROADMAP_STATUSES = ("active", "planned", "done", "deferred")
DOC_STATUSES = ("active", "planned", "living", "archived")
ISSUE_STATUSES = ("fixed", "local_fix", "open")
MATRIX_RESULTS = ("pass", "fail")
BATCH_LIFECYCLES = ("active", "archive")
ANCHOR_ROLES = ("anchor", "reference")
SWEEP_STATUSES = ("planned", "running", "completed")
SWEEP_DESIGNS = ("one_at_a_time", "matched_pairs", "full_factorial", "fractional_factorial")
CELL_ROLES = ("baseline", "variant", "control")
CONTRAST_KINDS = ("main_effect", "pair")
WEEK_KINDS = ("digest", "pivot")
SLIDE_COUNT = 6

PROJECT_KEYS = (
    "title",
    "subtitle",
    "mission",
    "current_focus",
    "research_question",
    "mechanism_axes",
    "roadmap",
    "competencies",
)
CONTRAST_KEYS = ("summary", "hub_owns", "external_owns", "rule")
RESEARCH_QUESTION_KEYS = ("statement", "statement_zh", "matched_budgets", "controls", "benchmark")
BENCHMARK_KEYS = ("name", "repo", "branches", "task_count", "horizon_hours", "judge")
MECHANISM_AXIS_KEYS = (
    "id",
    "index",
    "title",
    "title_zh",
    "dimension",
    "question",
    "factor_axes",
    "stage0_contrasts",
    "future_levels",
    "spec_docs",
)
STARTER_OPTION_KEYS = ("id", "label", "title", "summary", "components", "rationale")
DOC_SYNC_KEYS = ("title", "url", "step_version", "synced_on", "source_doc")
NAMING_KEYS = ("status", "note", "candidates")
NAMING_CANDIDATE_KEYS = ("rank", "name", "repo_slug", "rationale", "recommendation")
ROADMAP_KEYS = ("id", "label", "title", "status", "entry_gate", "summary", "stages")
STAGE_KEYS = ("id", "label", "title", "status", "summary")
COMPETENCY_KEYS = ("id", "title", "how", "artifacts", "related_phase")
DECISION_KEYS = (
    "id",
    "title",
    "date",
    "status",
    "milestone",
    "category",
    "owner",
    "context",
    "decision",
    "rationale",
    "consequences",
    "references",
)
BATCH_KEYS = (
    "id",
    "title",
    "lifecycle",
    "milestone",
    "date",
    "phase",
    "task_set",
    "task_id",
    "task_revision",
    "model",
    "route",
    "reasoning_effort",
    "replicates",
    "max_concurrency",
    "total_batch_seconds",
    "fixed_controls",
    "caveats",
    "external_paths",
    "summary_kpis",
    "strategies",
    "matrix_items",
    "root_causes",
    "visual_review",
    "key_takeaways",
)
EXTERNAL_PATH_KEYS = ("batch_dir", "analysis_html", "analysis_md")
STRATEGY_TEXT_KEYS = ("candidate_id", "revision_id", "run_id", "topic", "axis_label")
STRATEGY_INT_KEYS = (
    "passed_items",
    "total_items",
    "sim_passed",
    "sim_total",
    "browser_passed",
    "browser_total",
    "turns",
    "tool_calls",
    "reported_errors",
    "strict_errors",
    "bash_writes",
    "pkill_count",
    "prompt_tokens",
    "cached_tokens",
    "uncached_tokens",
    "completion_tokens",
    "peak_context_tokens",
    "prefix_breaks",
    "median_ttft_ms",
    "median_call_ms",
    "empty_reasoning_turns",
    "asset_count",
)
STRATEGY_NUMBER_KEYS = (
    "score",
    "wall_seconds",
    "api_seconds",
    "local_seconds",
    "cache_hit_rate",
    "peak_utilization_pct",
)
MATRIX_KEYS = ("item_id", "category", "results", "has_divergence")
ROOT_CAUSE_KEYS = (
    "id",
    "title",
    "item_ids",
    "failed_strategies",
    "passed_strategies",
    "error_message",
    "mechanism",
    "insight",
)
TAKEAWAY_KEYS = ("id", "title", "detail")
ANCHORS_KEYS = (
    "benchmark",
    "repo",
    "branch",
    "as_of",
    "sources",
    "leaderboard_size",
    "scoring",
    "caveats",
    "tasks",
    "entries",
    "feasibility",
    "takeaways",
)
ANCHOR_TASK_KEYS = ("id", "label", "gpus", "accepted", "feasible_on_1_2_gpu")
ANCHOR_ENTRY_KEYS = (
    "id",
    "model",
    "harness",
    "display",
    "role",
    "total_api_usd",
    "eci_blog",
    "eci_live",
    "rank_live",
    "speedups",
)
ANCHOR_NUMBER_KEYS = ("total_api_usd", "eci_blog", "eci_live")
SWEEP_KEYS = (
    "id",
    "title",
    "stage",
    "status",
    "factor_space",
    "designs",
    "task_set",
    "summary",
    "cells",
    "contrasts",
    "controls",
    "verification_checks",
)
CELL_KEYS = ("id", "label", "design", "role", "factors", "question")
SWEEP_CONTRAST_KEYS = ("id", "kind", "baseline_cell", "variant_cell", "reads_as")
SWEEP_CONTROL_KEYS = ("id", "title", "cells", "detail")
CHECK_KEYS = ("id", "target", "title", "detail")
IDEA_KEYS = (
    "id",
    "title",
    "phase",
    "track",
    "priority",
    "status",
    "proposer",
    "updated",
    "tags",
    "hypothesis",
    "design_sketch",
    "open_questions",
    "discussions",
)
DISCUSSION_KEYS = ("author", "date", "note")
WEEK_KEYS = (
    "id",
    "date",
    "title",
    "headline",
    "kpis",
    "completed_this_week",
    "top_findings",
    "decisions_and_transfers",
    "blockers_and_risks",
    "discussion_topics",
    "next_week_plan",
    "speaker_notes",
)
WEEK_LIST_KEYS = (
    "kpis",
    "completed_this_week",
    "top_findings",
    "decisions_and_transfers",
    "blockers_and_risks",
    "discussion_topics",
    "next_week_plan",
    "speaker_notes",
)
DOC_KEYS = (
    "path",
    "category",
    "audience",
    "status",
    "track",
    "summary",
    "order",
    "recommended_start",
)
EXTERNAL_LINK_KEYS = ("id", "title", "url", "kind", "summary", "order", "recommended_start")

_ISO_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
_ADR_ID_RE = re.compile(r"ADR-\d{3}")
_IDEA_ID_RE = re.compile(r"IDEA-\d{3}")
_ISSUE_ID_RE = re.compile(r"(?:ISS|F|ISSUE)-\d{3}")
_WEEK_ID_RE = re.compile(r"\d{4}-W\d{2}(?:-[a-z0-9]+)*")
_CHECKBOX_RE = re.compile(r"^\s*[-*] \[(?P<mark>[ xX])\] (?P<text>.+?)\s*$")
_ROUND_RE = re.compile(r"^Round (?P<number>\d+)\b")
_TRAILING_PAREN_RE = re.compile(r"^(?P<name>.*\S)\s*\((?P<note>[^()]*)\)$")
_DETAIL_HEADING_RE = re.compile(
    r"^### (?P<id>(?:ISS|F|ISSUE)-\d{3})\s*[—–-]\s*(?P<title>.+?)\s*$"
)
_DETAIL_BULLET_RE = re.compile(r"^- \*\*(?P<label>[^*]+?):\*\*\s*(?P<value>.*)$")
_BATCH_DATE_SUFFIX_RE = re.compile(r"(\d{4})(\d{2})(\d{2})$")
_DOC_SYNC_RE = re.compile(
    r"^\*\*(?:Sync Doc|KM Sync Doc):\*\*\s*\[`?(?P<title>[^`\]]+)`?\]\((?P<url>https?://[^)\s]+)\)"
    r"(?:\s*\(`?stepVersion`?\s*(?P<version>\d+)\))?"
)
_NUMBERED_BOLD_RE = re.compile(r"^(?P<index>\d+)\.\s+\*\*(?P<title>.+?):?\*\*:?\s*(?P<body>.*)$")
_AXIS_CELL_RE = re.compile(r"^(?P<index>\d+)\.\s*(?P<title>.+?)\s*\((?P<dimension>[^()]+)\)$")
_EXTERNAL_REFERENCE_PREFIXES = ("~", "../", "/", "https://", "http://")

_DETAIL_LABELS = {
    "date / context": "date_context",
    "observed behavior": "observed",
    "expected behavior": "expected",
    "workaround": "workaround",
    "candidate selective transfer": "candidate_transfer",
    "resolution": "resolution",
    "what remains": "remaining",
}
_DETAIL_FIELDS = tuple(_DETAIL_LABELS.values())
DETAIL_ONLY_TRANSFER_STATUS = "Logged in Detailed Notes only (no ledger row yet)"


class BoardDataError(ValueError):
    """The curated data does not satisfy the Project Hub schema."""

    def __init__(self, problems: Sequence[str]) -> None:
        self.problems = list(problems)
        lines = "\n".join(f"  - {problem}" for problem in self.problems)
        super().__init__(f"board data is invalid ({len(self.problems)} problem(s)):\n{lines}")


class _Problems:
    """Collects every validation problem so one sync run reports them all."""

    def __init__(self) -> None:
        self.items: list[str] = []

    def add(self, where: str, message: str) -> None:
        self.items.append(f"{where}: {message}")

    def require(self, obj: object, keys: Iterable[str], where: str) -> bool:
        if not isinstance(obj, Mapping):
            self.add(where, "must be a mapping")
            return False
        missing = [key for key in keys if key not in obj or obj[key] is None]
        if missing:
            self.add(where, f"missing required key(s): {', '.join(missing)}")
        return not missing

    def choice(self, value: object, allowed: Sequence[str], where: str) -> None:
        if value not in allowed:
            self.add(where, f"{value!r} is not one of {', '.join(allowed)}")

    def iso_date(self, value: object, where: str) -> None:
        if not isinstance(value, str) or not _ISO_DATE_RE.fullmatch(value):
            self.add(where, f"{value!r} is not a quoted YYYY-MM-DD date string")

    def raise_if_any(self) -> None:
        if self.items:
            raise BoardDataError(self.items)


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _as_list(value: object) -> list[Any]:
    return list(value) if isinstance(value, list) else []


def _as_dict(value: object) -> dict[str, Any]:
    return dict(value) if isinstance(value, dict) else {}


def canonical_factor_space_id(raw: Mapping[str, Any]) -> str:
    """Compute a deterministic SHA-256 identifier for a factor space definition."""
    canonical = json.dumps(raw, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def resolve_repo_root(
    hub_root: Path = HUB_ROOT,
    data_dir: Path | None = None,
    explicit_root: Path | None = None,
) -> Path:
    """Resolve the repository root for standalone or embedded subdirectory mode.

    Precedence:
    1. ``explicit_root`` (``--repo-root`` CLI flag),
    2. ``sources.repo_root`` in ``data/project.yaml`` (resolved relative to ``hub_root``),
    3. ``hub_root`` if ``hub_root/.git`` exists (standalone clone),
    4. ``hub_root.parent`` if ``hub_root.parent/.git`` exists (embedded subdirectory),
    5. ``hub_root`` fallback.
    """
    if explicit_root is not None:
        return explicit_root.expanduser().resolve()
    base_data = data_dir if data_dir is not None else (hub_root / "data")
    project_yaml = base_data / "project.yaml"
    if project_yaml.is_file():
        try:
            raw = yaml.safe_load(project_yaml.read_text(encoding="utf-8"))
        except yaml.YAMLError:
            raw = None
        if isinstance(raw, Mapping):
            configured = _as_dict(raw.get("sources")).get("repo_root")
            if isinstance(configured, str) and configured.strip():
                candidate = Path(configured.strip()).expanduser()
                return (
                    candidate.resolve()
                    if candidate.is_absolute()
                    else (hub_root / candidate).resolve()
                )
    if (hub_root / ".git").exists():
        return hub_root.resolve()
    if (hub_root.parent / ".git").exists():
        return hub_root.parent.resolve()
    return hub_root.resolve()


# --------------------------------------------------------------------------------------
# Curated YAML
# --------------------------------------------------------------------------------------


def load_curated(data_dir: Path | None = None) -> dict[str, dict[str, Any]]:
    """Read every curated YAML file; keys are file stems (``project``, ``decisions``...)."""
    base = data_dir or DEFAULT_DATA_DIR
    problems = _Problems()
    loaded: dict[str, dict[str, Any]] = {}
    for name in CURATED_FILES:
        path = base / name
        try:
            raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            problems.add(name, f"file not found at {path}")
            continue
        except yaml.YAMLError as exc:
            problems.add(name, f"YAML does not parse: {exc}")
            continue
        if not isinstance(raw, dict):
            problems.add(name, "top level must be a mapping")
            continue
        loaded[path.stem] = raw
    problems.raise_if_any()
    return loaded


def _require_each(
    entries: object, keys: Iterable[str], where: str, problems: _Problems
) -> list[Mapping[str, Any]]:
    """Check every entry of a non-empty list for its keys; return the complete entries."""
    if not isinstance(entries, list) or not entries:
        problems.add(where, "must be a non-empty list")
        return []
    key_list = tuple(keys)
    complete: list[Mapping[str, Any]] = []
    for index, entry in enumerate(entries):
        if problems.require(entry, key_list, f"{where}[{index}]"):
            complete.append(entry)
    return complete


def _require_unique(
    entries: Sequence[Mapping[str, Any]], key: str, where: str, problems: _Problems
) -> list[str]:
    """Report duplicate ``key`` values; return the values in order."""
    values = [str(entry[key]) for entry in entries]
    for value, count in Counter(values).items():
        if count > 1:
            problems.add(where, f"duplicate {key} {value}")
    return values


def _validate_research_frame(project: Mapping[str, Any], where: str, problems: _Problems) -> None:
    """Validate research question, mechanism axes, optional starter option, sync doc, and naming."""
    question = project["research_question"]
    if problems.require(question, RESEARCH_QUESTION_KEYS, f"{where} research_question"):
        benchmark_where = f"{where} research_question benchmark"
        problems.require(question["benchmark"], BENCHMARK_KEYS, benchmark_where)
        controls_where = f"{where} research_question controls"
        _require_each(question["controls"], ("id", "title", "detail"), controls_where, problems)

    axes_where = f"{where} mechanism_axes"
    axes = _require_each(project["mechanism_axes"], MECHANISM_AXIS_KEYS, axes_where, problems)
    _require_unique(axes, "id", axes_where, problems)
    expected = list(range(1, len(axes) + 1))
    if axes and [axis["index"] for axis in axes] != expected:
        problems.add(axes_where, f"must hold index 1..{len(axes)} in order")
    for axis in axes:
        if not isinstance(axis["factor_axes"], list) or not axis["factor_axes"]:
            problems.add(f"{axes_where} {axis['id']} factor_axes", "must be a non-empty list")

    starter = project.get("starter_option")
    if starter is not None and problems.require(
        starter, STARTER_OPTION_KEYS, f"{where} starter_option"
    ):
        components_where = f"{where} starter_option components"
        _require_each(starter["components"], ("name", "role"), components_where, problems)

    doc_sync = project.get("doc_sync")
    if doc_sync is not None and problems.require(doc_sync, DOC_SYNC_KEYS, f"{where} doc_sync"):
        if not _is_int(doc_sync["step_version"]):
            problems.add(f"{where} doc_sync step_version", "must be an integer")
        if not str(doc_sync["url"]).startswith("https://"):
            problems.add(f"{where} doc_sync url", "must be an https:// URL")
        problems.iso_date(doc_sync["synced_on"], f"{where} doc_sync synced_on")

    naming = project.get("naming")
    if naming is not None and problems.require(naming, NAMING_KEYS, f"{where} naming"):
        candidates_where = f"{where} naming candidates"
        candidates = _require_each(
            naming["candidates"], NAMING_CANDIDATE_KEYS, candidates_where, problems
        )
        _require_unique(candidates, "name", candidates_where, problems)
        if [candidate["rank"] for candidate in candidates] != list(range(1, len(candidates) + 1)):
            problems.add(candidates_where, "rank must count 1..N in order")


def _validate_project(project: Mapping[str, Any], problems: _Problems) -> None:
    where = "project.yaml"
    if not problems.require(project, PROJECT_KEYS, where):
        return
    boundary = project.get("system_boundary")
    if boundary is not None:
        problems.require(boundary, CONTRAST_KEYS, f"{where} system_boundary")
    _validate_research_frame(project, where, problems)
    phases = _require_each(project["roadmap"], ROADMAP_KEYS, f"{where} roadmap", problems)
    phase_ids = _require_unique(phases, "id", f"{where} roadmap", problems)
    for phase in phases:
        phase_where = f"{where} roadmap {phase['id']}"
        problems.choice(phase["status"], ROADMAP_STATUSES, f"{phase_where} status")
        for stage_index, stage in enumerate(_as_list(phase["stages"])):
            stage_where = f"{phase_where} stages[{stage_index}]"
            if problems.require(stage, STAGE_KEYS, stage_where):
                problems.choice(stage["status"], ROADMAP_STATUSES, f"{stage_where} status")
    competencies_where = f"{where} competencies"
    competencies = _require_each(
        project["competencies"], COMPETENCY_KEYS, competencies_where, problems
    )
    for competency in competencies:
        if competency["related_phase"] not in phase_ids:
            problems.add(
                f"{competencies_where} {competency['id']} related_phase",
                f"{competency['related_phase']!r} is not a roadmap id",
            )


def _validate_unique_ids(
    entries: Sequence[Any], key: str, pattern: re.Pattern[str], where: str, problems: _Problems
) -> None:
    seen: set[str] = set()
    for index, entry in enumerate(entries):
        value = entry.get(key) if isinstance(entry, Mapping) else None
        if not isinstance(value, str) or not pattern.fullmatch(value):
            problems.add(f"{where}[{index}] {key}", f"{value!r} does not match {pattern.pattern}")
            continue
        if value in seen:
            problems.add(f"{where}[{index}] {key}", f"duplicate id {value}")
        seen.add(value)


def _validate_decisions(decisions: Sequence[Any], problems: _Problems) -> None:
    where = "decisions.yaml decisions"
    _validate_unique_ids(decisions, "id", _ADR_ID_RE, where, problems)
    for index, entry in enumerate(decisions):
        entry_where = f"{where}[{index}]"
        if not problems.require(entry, DECISION_KEYS, entry_where):
            continue
        problems.choice(entry["status"], DECISION_STATUSES, f"{entry_where} status")
        if not isinstance(entry["milestone"], str) or not entry["milestone"].strip():
            problems.add(f"{entry_where} milestone", "must be a non-empty string")
        problems.iso_date(entry["date"], f"{entry_where} date")
        for key in ("consequences", "references"):
            if not isinstance(entry[key], list) or not entry[key]:
                problems.add(f"{entry_where} {key}", "must be a non-empty list")


def _validate_strategy(strategy: Mapping[str, Any], where: str, problems: _Problems) -> None:
    required = (
        *STRATEGY_TEXT_KEYS,
        *STRATEGY_INT_KEYS,
        *STRATEGY_NUMBER_KEYS,
        "factors",
        "native_tools",
        "pareto_frontier",
        "notes",
    )
    if not problems.require(strategy, required, where):
        return
    for key in STRATEGY_INT_KEYS:
        if not _is_int(strategy[key]):
            problems.add(f"{where} {key}", f"{strategy[key]!r} must be an integer")
    for key in STRATEGY_NUMBER_KEYS:
        if not _is_number(strategy[key]):
            problems.add(f"{where} {key}", f"{strategy[key]!r} must be a number")
    if not isinstance(strategy["pareto_frontier"], bool):
        problems.add(f"{where} pareto_frontier", "must be true or false")
    if not isinstance(strategy["factors"], dict) or not strategy["factors"]:
        problems.add(f"{where} factors", "must be a non-empty mapping")
    tools = strategy["native_tools"]
    if not isinstance(tools, dict) or not tools:
        problems.add(f"{where} native_tools", "must be a non-empty mapping")
    elif any(value is not None and not _is_int(value) for value in tools.values()):
        problems.add(f"{where} native_tools", "values must be integers or null")
    if _is_int(strategy["prompt_tokens"]) and _is_int(strategy["cached_tokens"]):
        uncached = strategy["prompt_tokens"] - strategy["cached_tokens"]
        if strategy["uncached_tokens"] != uncached:
            problems.add(f"{where} uncached_tokens", f"expected {uncached} (prompt - cached)")


def _validate_matrix(batch: Mapping[str, Any], where: str, problems: _Problems) -> None:
    strategies = [s for s in _as_list(batch["strategies"]) if isinstance(s, Mapping)]
    ids = [str(s.get("candidate_id")) for s in strategies]
    if len(set(ids)) != len(ids):
        problems.add(f"{where} strategies", "candidate_id values must be unique")
    totals: Counter[str] = Counter()
    rules: Counter[str] = Counter()
    browser: Counter[str] = Counter()
    seen_items: set[str] = set()
    items = _as_list(batch["matrix_items"])
    for index, item in enumerate(items):
        item_where = f"{where} matrix_items[{index}]"
        if not problems.require(item, MATRIX_KEYS, item_where):
            continue
        item_id = str(item["item_id"])
        if item_id in seen_items:
            problems.add(item_where, f"duplicate item_id {item_id}")
        seen_items.add(item_id)
        results = _as_dict(item["results"])
        if set(results) != set(ids):
            problems.add(f"{item_where} results", "must have one entry per strategy")
            continue
        for candidate, result in results.items():
            problems.choice(result, MATRIX_RESULTS, f"{item_where} results.{candidate}")
            if result == "pass":
                totals[candidate] += 1
                category = str(item["category"])
                if category.startswith("rules"):
                    rules[candidate] += 1
                elif category == "browser":
                    browser[candidate] += 1
        diverges = len(set(results.values())) > 1
        if item["has_divergence"] is not diverges:
            problems.add(f"{item_where} has_divergence", f"expected {str(diverges).lower()}")
    categories = {str(item.get("category")) for item in items if isinstance(item, Mapping)}
    for strategy in strategies:
        candidate = str(strategy.get("candidate_id"))
        checks: list[tuple[str, int, int]] = [("passed_items", totals[candidate], len(items))]
        if any(category.startswith("rules") for category in categories):
            checks.append(("sim_passed", rules[candidate], -1))
        if "browser" in categories:
            checks.append(("browser_passed", browser[candidate], -1))
        for key, counted, total in checks:
            if strategy.get(key) != counted:
                problems.add(
                    f"{where} strategy {candidate} {key}",
                    f"is {strategy.get(key)!r} but the matrix has {counted} pass result(s)",
                )
            if total >= 0 and strategy.get("total_items") != total:
                problems.add(
                    f"{where} strategy {candidate} total_items",
                    f"is {strategy.get('total_items')!r} but the matrix has {total} item(s)",
                )


def _validate_batch_refs(batch: Mapping[str, Any], where: str, problems: _Problems) -> None:
    strategy_ids = {
        str(s.get("candidate_id")) for s in _as_list(batch["strategies"]) if isinstance(s, Mapping)
    }
    item_ids = {
        str(i.get("item_id")) for i in _as_list(batch["matrix_items"]) if isinstance(i, Mapping)
    }
    for index, cause in enumerate(_as_list(batch["root_causes"])):
        cause_where = f"{where} root_causes[{index}]"
        if not problems.require(cause, ROOT_CAUSE_KEYS, cause_where):
            continue
        for item_id in _as_list(cause["item_ids"]):
            if item_id not in item_ids:
                problems.add(cause_where, f"unknown matrix item {item_id!r}")
        for key in ("failed_strategies", "passed_strategies"):
            for candidate in _as_list(cause[key]):
                if candidate not in strategy_ids:
                    problems.add(f"{cause_where} {key}", f"unknown strategy {candidate!r}")
    for index, takeaway in enumerate(_as_list(batch["key_takeaways"])):
        problems.require(takeaway, TAKEAWAY_KEYS, f"{where} key_takeaways[{index}]")


def _validate_experiments(batches: Sequence[Any], problems: _Problems) -> None:
    where = "experiments.yaml batches"
    seen: set[str] = set()
    for index, batch in enumerate(batches):
        batch_where = f"{where}[{index}]"
        if not problems.require(batch, BATCH_KEYS, batch_where):
            continue
        if batch["id"] in seen:
            problems.add(batch_where, f"duplicate batch id {batch['id']}")
        seen.add(str(batch["id"]))
        problems.iso_date(batch["date"], f"{batch_where} date")
        problems.choice(batch["lifecycle"], BATCH_LIFECYCLES, f"{batch_where} lifecycle")
        problems.require(batch["external_paths"], EXTERNAL_PATH_KEYS, f"{batch_where} paths")
        strategies = _as_list(batch["strategies"])
        if not strategies:
            problems.add(f"{batch_where} strategies", "must not be empty")
        before = len(problems.items)
        for strategy_index, strategy in enumerate(strategies):
            strategy_where = f"{batch_where} strategies[{strategy_index}]"
            if isinstance(strategy, Mapping):
                _validate_strategy(strategy, strategy_where, problems)
            else:
                problems.add(strategy_where, "must be a mapping")
        if len(problems.items) == before:
            _validate_matrix(batch, batch_where, problems)
            _validate_batch_refs(batch, batch_where, problems)


def _validate_anchors(anchors: Mapping[str, Any], problems: _Problems) -> None:
    if not anchors:
        return
    where = "experiments.yaml external_anchors"
    if not problems.require(anchors, ANCHORS_KEYS, where):
        return
    problems.iso_date(anchors["as_of"], f"{where} as_of")
    if not _is_int(anchors["leaderboard_size"]):
        problems.add(f"{where} leaderboard_size", "must be an integer")
    _require_each(anchors["sources"], ("label", "url"), f"{where} sources", problems)
    tasks = _require_each(anchors["tasks"], ANCHOR_TASK_KEYS, f"{where} tasks", problems)
    task_ids = _require_unique(tasks, "id", f"{where} tasks", problems)
    entries = _require_each(anchors["entries"], ANCHOR_ENTRY_KEYS, f"{where} entries", problems)
    _require_unique(entries, "id", f"{where} entries", problems)
    for entry in entries:
        entry_where = f"{where} entry {entry['id']}"
        problems.choice(entry["role"], ANCHOR_ROLES, f"{entry_where} role")
        for key in ANCHOR_NUMBER_KEYS:
            if not _is_number(entry[key]) or entry[key] <= 0:
                problems.add(f"{entry_where} {key}", f"{entry[key]!r} must be a positive number")
        if not _is_int(entry["rank_live"]):
            problems.add(f"{entry_where} rank_live", "must be an integer")
        speedups = entry["speedups"]
        if not isinstance(speedups, dict) or set(speedups) != set(task_ids):
            problems.add(f"{entry_where} speedups", "must have exactly one value per task id")
        elif any(not _is_number(value) for value in speedups.values()):
            problems.add(f"{entry_where} speedups", "values must be numbers")
    if sum(1 for entry in entries if entry["role"] == "anchor") != 1:
        problems.add(f"{where} entries", "exactly one entry must have role anchor")
    feasibility = anchors["feasibility"]
    if problems.require(feasibility, ("gpu_budget", "task_ids", "note"), f"{where} feasibility"):
        flagged = sorted(str(task["id"]) for task in tasks if task["feasible_on_1_2_gpu"] is True)
        if sorted(str(task_id) for task_id in _as_list(feasibility["task_ids"])) != flagged:
            problems.add(
                f"{where} feasibility task_ids",
                f"must list the tasks flagged feasible_on_1_2_gpu: {', '.join(flagged)}",
            )


def _validate_sweeps(sweeps: Sequence[Any], problems: _Problems) -> None:
    where = "experiments.yaml planned_sweeps"
    seen: set[str] = set()
    for index, sweep in enumerate(sweeps):
        sweep_where = f"{where}[{index}]"
        if not problems.require(sweep, SWEEP_KEYS, sweep_where):
            continue
        if sweep["id"] in seen:
            problems.add(sweep_where, f"duplicate sweep id {sweep['id']}")
        seen.add(str(sweep["id"]))
        sweep_where = f"{where} {sweep['id']}"
        problems.choice(sweep["status"], SWEEP_STATUSES, f"{sweep_where} status")
        designs = _as_list(sweep["designs"])
        if not designs:
            problems.add(f"{sweep_where} designs", "must be a non-empty list")
        for design in designs:
            problems.choice(design, SWEEP_DESIGNS, f"{sweep_where} designs")
        cells = _require_each(sweep["cells"], CELL_KEYS, f"{sweep_where} cells", problems)
        cell_ids = _require_unique(cells, "id", f"{sweep_where} cells", problems)
        for cell in cells:
            cell_where = f"{sweep_where} cell {cell['id']}"
            problems.choice(cell["role"], CELL_ROLES, f"{cell_where} role")
            if cell["design"] not in designs:
                problems.add(f"{cell_where} design", f"{cell['design']!r} is not a sweep design")
            if not isinstance(cell["factors"], dict) or not cell["factors"]:
                problems.add(f"{cell_where} factors", "must be a non-empty mapping")
        if sum(1 for cell in cells if cell["role"] == "baseline") != 1:
            problems.add(f"{sweep_where} cells", "exactly one cell must have role baseline")
        contrasts_where = f"{sweep_where} contrasts"
        contrasts = _require_each(
            sweep["contrasts"], SWEEP_CONTRAST_KEYS, contrasts_where, problems
        )
        _require_unique(contrasts, "id", contrasts_where, problems)
        for contrast in contrasts:
            contrast_where = f"{sweep_where} contrast {contrast['id']}"
            problems.choice(contrast["kind"], CONTRAST_KINDS, f"{contrast_where} kind")
            for key in ("baseline_cell", "variant_cell"):
                if contrast[key] not in cell_ids:
                    problems.add(f"{contrast_where} {key}", f"unknown cell {contrast[key]!r}")
            if contrast["kind"] == "pair" and not _as_list(contrast.get("varying_axes")):
                problems.add(f"{contrast_where} varying_axes", "a pair must declare them")
        controls_where = f"{sweep_where} controls"
        for control in _require_each(
            sweep["controls"], SWEEP_CONTROL_KEYS, controls_where, problems
        ):
            for cell_id in _as_list(control["cells"]):
                if cell_id not in cell_ids:
                    problems.add(f"{controls_where} {control['id']}", f"unknown cell {cell_id!r}")
        checks_where = f"{sweep_where} verification_checks"
        checks = _require_each(sweep["verification_checks"], CHECK_KEYS, checks_where, problems)
        _require_unique(checks, "id", checks_where, problems)
        for check in checks:
            if not isinstance(check["target"], str) or not check["target"].strip():
                problems.add(
                    f"{checks_where} {check['id']} target", "must be a non-empty target label"
                )


def _validate_sweep_against_space(
    sweep: Mapping[str, Any], space: Mapping[str, Any], where: str, problems: _Problems
) -> None:
    """Check a planned sweep against the live factor space it names."""
    levels: dict[str, list[Any]] = {
        str(axis["name"]): list(axis["levels"]) for axis in space["axes"]
    }
    default: Mapping[str, Any] = space["default_cell"]
    cells: dict[str, dict[str, Any]] = {}
    baseline_id: str | None = None
    for cell in _as_list(sweep["cells"]):
        factors = _as_dict(cell.get("factors"))
        cell_where = f"{where} cell {cell.get('id')} factors"
        if set(factors) != set(levels):
            problems.add(cell_where, f"must set exactly the axes of {space['name']}")
            continue
        bad = [name for name, level in factors.items() if level not in levels[name]]
        if bad:
            for name in bad:
                problems.add(cell_where, f"{factors[name]!r} is not a level of {name}")
            continue
        cells[str(cell["id"])] = factors
        if cell.get("role") == "baseline":
            baseline_id = str(cell["id"])
    if baseline_id is not None and cells[baseline_id] != dict(default):
        message = f"must equal the default cell of {space['name']}"
        problems.add(f"{where} cell {baseline_id}", message)

    covered: set[tuple[str, str]] = set()
    for contrast in _as_list(sweep["contrasts"]):
        left = cells.get(str(contrast.get("baseline_cell")))
        right = cells.get(str(contrast.get("variant_cell")))
        if left is None or right is None:
            continue
        contrast_where = f"{where} contrast {contrast.get('id')}"
        differing = [name for name in levels if left[name] != right[name]]
        if contrast.get("kind") == "main_effect":
            if contrast.get("baseline_cell") != baseline_id:
                problems.add(contrast_where, "a main_effect must start from the baseline cell")
            elif len(differing) != 1:
                changed = ", ".join(differing) or "none"
                problems.add(contrast_where, f"a main_effect changes exactly one axis: {changed}")
            else:
                covered.add((differing[0], str(right[differing[0]])))
        elif sorted(differing) != sorted(str(a) for a in _as_list(contrast.get("varying_axes"))):
            problems.add(contrast_where, f"the pair differs on {', '.join(differing) or 'no axis'}")
    if "one_at_a_time" in _as_list(sweep["designs"]):
        expected = {
            (name, str(level))
            for name, axis_levels in levels.items()
            for level in axis_levels
            if level != default[name]
        }
        for name, level in sorted(expected - covered):
            message = f"one_at_a_time has no main_effect for {name}={level}"
            problems.add(f"{where} contrasts", message)

    inert = sweep.get("inert_when_single")
    if inert is not None and problems.require(
        inert, ("axis", "inert_axes"), f"{where} inert_when_single"
    ):
        axis_name = str(inert["axis"])
        inert_levels = _as_list(inert.get("levels")) or (
            [inert["level"]] if inert.get("level") is not None else []
        )
        if not inert_levels:
            problems.add(f"{where} inert_when_single", "must declare level or levels")
        elif axis_name not in levels or any(lv not in levels[axis_name] for lv in inert_levels):
            problems.add(f"{where} inert_when_single", "names an unknown axis level")
        for name in _as_list(inert["inert_axes"]):
            if name not in levels:
                problems.add(f"{where} inert_when_single", f"unknown axis {name!r}")


def _validate_ideas(ideas: Sequence[Any], problems: _Problems) -> None:
    where = "ideas.yaml ideas"
    _validate_unique_ids(ideas, "id", _IDEA_ID_RE, where, problems)
    for index, idea in enumerate(ideas):
        idea_where = f"{where}[{index}]"
        if not problems.require(idea, IDEA_KEYS, idea_where):
            continue
        problems.choice(idea["priority"], IDEA_PRIORITIES, f"{idea_where} priority")
        problems.choice(idea["status"], IDEA_STATUSES, f"{idea_where} status")
        if not isinstance(idea["track"], str) or not idea["track"].strip():
            problems.add(f"{idea_where} track", "must be a non-empty string")
        problems.iso_date(idea["updated"], f"{idea_where} updated")
        for key in ("tags", "design_sketch", "open_questions", "discussions"):
            if not isinstance(idea[key], list):
                problems.add(f"{idea_where} {key}", "must be a list")
        for note_index, note in enumerate(_as_list(idea["discussions"])):
            note_where = f"{idea_where} discussions[{note_index}]"
            if problems.require(note, DISCUSSION_KEYS, note_where):
                problems.iso_date(note["date"], f"{note_where} date")


def _validate_weekly(weeks: Sequence[Any], problems: _Problems) -> None:
    where = "weekly.yaml weeks"
    if not weeks:
        problems.add(where, "must not be empty")
    _validate_unique_ids(weeks, "id", _WEEK_ID_RE, where, problems)
    for index, week in enumerate(weeks):
        week_where = f"{where}[{index}]"
        if not problems.require(week, WEEK_KEYS, week_where):
            continue
        problems.iso_date(week["date"], f"{week_where} date")
        if week.get("kind") is not None:
            problems.choice(week["kind"], WEEK_KINDS, f"{week_where} kind")
        notes = _as_list(week["speaker_notes"])
        indexes = [n.get("slide_index") for n in notes if isinstance(n, Mapping)]
        if indexes != list(range(1, SLIDE_COUNT + 1)):
            problems.add(
                f"{week_where} speaker_notes",
                f"must hold slide_index 1..{SLIDE_COUNT} in order, found {indexes}",
            )
        for note_index, note in enumerate(notes):
            note_where = f"{week_where} speaker_notes[{note_index}]"
            problems.require(note, ("slide_index", "title", "notes"), note_where)
        for key in WEEK_LIST_KEYS:
            if not isinstance(week[key], list):
                problems.add(f"{week_where} {key}", "must be a list")


def _validate_docs(docs: Sequence[Any], links: Sequence[Any], problems: _Problems) -> None:
    where = "docs_curated.yaml docs"
    seen: set[str] = set()
    for index, doc in enumerate(docs):
        doc_where = f"{where}[{index}]"
        if not problems.require(doc, DOC_KEYS, doc_where):
            continue
        problems.choice(doc["status"], DOC_STATUSES, f"{doc_where} status")
        if not isinstance(doc["track"], str) or not doc["track"].strip():
            problems.add(f"{doc_where} track", "must be a non-empty string")
        if doc["path"] in seen:
            problems.add(doc_where, f"duplicate path {doc['path']}")
        seen.add(str(doc["path"]))
        if not _is_int(doc["order"]):
            problems.add(f"{doc_where} order", "must be an integer")
        if not isinstance(doc["recommended_start"], bool):
            problems.add(f"{doc_where} recommended_start", "must be true or false")
        if not isinstance(doc["audience"], list) or not doc["audience"]:
            problems.add(f"{doc_where} audience", "must be a non-empty list")
    links_where = "docs_curated.yaml external_links"
    link_ids: set[str] = set()
    for index, link in enumerate(links):
        link_where = f"{links_where}[{index}]"
        if not problems.require(link, EXTERNAL_LINK_KEYS, link_where):
            continue
        if link["id"] in link_ids:
            problems.add(link_where, f"duplicate id {link['id']}")
        link_ids.add(str(link["id"]))
        if not str(link["url"]).startswith("https://"):
            problems.add(f"{link_where} url", "must be an https:// URL")
        if not _is_int(link["order"]):
            problems.add(f"{link_where} order", "must be an integer")
        if not isinstance(link["recommended_start"], bool):
            problems.add(f"{link_where} recommended_start", "must be true or false")


def _validate_cross_refs(
    curated: Mapping[str, Mapping[str, Any]],
    issue_ids: set[str] | None,
    problems: _Problems,
) -> None:
    def ids_of(items: object, key: str) -> set[str]:
        return {str(i.get(key)) for i in _as_list(items) if isinstance(i, Mapping)}

    experiments = curated["experiments"]
    batches = _as_list(experiments.get("batches"))
    sweeps = _as_list(experiments.get("planned_sweeps"))
    batch_ids = ids_of(batches, "id")
    sweep_ids = ids_of(sweeps, "id")
    anchor_ids = ids_of(_as_dict(experiments.get("external_anchors")).get("entries"), "id")
    idea_ids = ids_of(curated["ideas"].get("ideas"), "id")
    decision_ids = ids_of(curated["decisions"].get("decisions"), "id")
    phase_ids = ids_of(curated["project"].get("roadmap"), "id")
    axis_ids = ids_of(curated["project"].get("mechanism_axes"), "id")

    def check_ideas(refs: object, where: str) -> None:
        for ref in _as_list(refs):
            if ref not in idea_ids:
                problems.add(where, f"unknown idea {ref!r}")

    def check_known(refs: object, known: set[str], label: str, where: str) -> None:
        for ref in _as_list(refs):
            if ref not in known:
                problems.add(where, f"unknown {label} {ref!r}")

    for batch in batches:
        if not isinstance(batch, Mapping):
            continue
        where = f"experiments.yaml batch {batch.get('id')}"
        for cause in _as_list(batch.get("root_causes")):
            check_ideas(_as_dict(cause).get("related_ideas"), f"{where} root_causes")
        for takeaway in _as_list(batch.get("key_takeaways")):
            check_ideas(_as_dict(takeaway).get("follow_ups"), f"{where} key_takeaways")

    for sweep in sweeps:
        if not isinstance(sweep, Mapping):
            continue
        where = f"experiments.yaml planned sweep {sweep.get('id')}"
        check_known([sweep.get("stage")], phase_ids, "roadmap id", f"{where} stage")
        for key in ("cells", "contrasts"):
            for entry in _as_list(sweep.get(key)):
                axis = _as_dict(entry).get("mechanism_axis")
                if axis is not None:
                    check_known([axis], axis_ids, "mechanism axis", f"{where} {key}")
        for check in _as_list(sweep.get("verification_checks")):
            refs = _as_dict(check)
            checks_where = f"{where} verification_checks"
            if issue_ids is not None:
                check_known(
                    refs.get("issue_refs") or refs.get("friction_refs"),
                    issue_ids,
                    "issue id",
                    checks_where,
                )
            check_known(refs.get("decision_refs"), decision_ids, "decision", checks_where)

    for week in _as_list(curated["weekly"].get("weeks")):
        if not isinstance(week, Mapping):
            continue
        where = f"weekly.yaml week {week.get('id')}"
        spotlight = week.get("experiment_spotlight_batch_id")
        if spotlight is not None and spotlight not in batch_ids:
            problems.add(where, f"experiment_spotlight_batch_id {spotlight!r} is not a batch id")
        if week.get("spotlight_sweep_id") is not None:
            sweep_ref = [week["spotlight_sweep_id"]]
            check_known(sweep_ref, sweep_ids, "planned sweep", f"{where} spotlight_sweep_id")
        check_known(
            week.get("spotlight_anchor_ids"),
            anchor_ids,
            "external anchor",
            f"{where} spotlight_anchor_ids",
        )
        for key in ("top_findings", "discussion_topics", "next_week_plan"):
            for entry in _as_list(week.get(key)):
                check_ideas(_as_dict(entry).get("idea_refs"), f"{where} {key}")
        for entry in _as_list(week.get("decisions_and_transfers")):
            ref = _as_dict(entry).get("ref")
            kind = _as_dict(entry).get("kind")
            if kind not in ("decision", "transfer"):
                problems.add(f"{where} decisions_and_transfers", f"unknown kind {kind!r}")
            elif kind == "decision" and ref not in decision_ids:
                problems.add(f"{where} decisions_and_transfers", f"unknown decision ref {ref!r}")
            elif kind == "transfer" and issue_ids is not None and ref not in issue_ids:
                problems.add(f"{where} decisions_and_transfers", f"unknown transfer ref {ref!r}")


def _validate_live_refs(
    curated: Mapping[str, Mapping[str, Any]],
    factor_spaces: Sequence[Mapping[str, Any]],
    backend_id: str | None,
    problems: _Problems,
) -> None:
    """Check curated YAML against the loaded live factor spaces and optional descriptor."""
    by_name = {str(space["name"]): space for space in factor_spaces}
    active_axes = {
        str(axis["name"])
        for space in factor_spaces
        if space.get("role") == "active"
        for axis in space["axes"]
    }
    project = curated["project"]
    if active_axes:
        for axis in _as_list(project.get("mechanism_axes")):
            for name in _as_list(_as_dict(axis).get("factor_axes")):
                if name not in active_axes:
                    where = f"project.yaml mechanism_axes {_as_dict(axis).get('id')} factor_axes"
                    problems.add(where, f"{name!r} is not an axis of the active factor space")
    pinned = _as_dict(project.get("naming")).get("pinned_backend_id")
    if backend_id is not None and pinned and pinned != backend_id:
        problems.add(
            "project.yaml naming pinned_backend_id",
            f"is {pinned!r} but descriptor gives {backend_id!r}",
        )
    for sweep in _as_list(curated["experiments"].get("planned_sweeps")):
        if not isinstance(sweep, Mapping):
            continue
        where = f"experiments.yaml planned sweep {sweep.get('id')}"
        space = by_name.get(str(sweep.get("factor_space")))
        if space is None:
            problems.add(f"{where} factor_space", f"{sweep.get('factor_space')!r} is not loaded")
        else:
            _validate_sweep_against_space(sweep, space, where, problems)


def validate_curated(
    curated: Mapping[str, Mapping[str, Any]],
    issue_ids: Iterable[str] | None = None,
    *,
    factor_spaces: Sequence[Mapping[str, Any]] | None = None,
    backend_id: str | None = None,
) -> None:
    """Raise ``BoardDataError`` listing every schema problem in the curated YAML."""
    problems = _Problems()
    experiments = curated["experiments"]
    docs_curated = curated["docs_curated"]
    _validate_project(curated["project"], problems)
    _validate_decisions(_as_list(curated["decisions"].get("decisions")), problems)
    _validate_experiments(_as_list(experiments.get("batches")), problems)
    _validate_anchors(_as_dict(experiments.get("external_anchors")), problems)
    _validate_sweeps(_as_list(experiments.get("planned_sweeps")), problems)
    _validate_ideas(_as_list(curated["ideas"].get("ideas")), problems)
    _validate_weekly(_as_list(curated["weekly"].get("weeks")), problems)
    _validate_docs(
        _as_list(docs_curated.get("docs")), _as_list(docs_curated.get("external_links")), problems
    )
    problems.raise_if_any()
    issue_set = set(issue_ids) if issue_ids is not None else None
    _validate_cross_refs(curated, issue_set, problems)
    problems.raise_if_any()
    if factor_spaces is not None:
        _validate_live_refs(curated, factor_spaces, backend_id, problems)
        problems.raise_if_any()


# --------------------------------------------------------------------------------------
# Live parsers (read-only, graceful fallback when optional files are missing)
# --------------------------------------------------------------------------------------


def _slug(text: str, used: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "section"
    slug = base
    suffix = 2
    while slug in used:
        slug = f"{base}-{suffix}"
        suffix += 1
    used.add(slug)
    return slug


def _task_section(title: str, line: int, used: set[str]) -> dict[str, Any]:
    round_match = _ROUND_RE.match(title)
    date_match = _ISO_DATE_RE.search(title)
    is_open_gate = title.lower().startswith("open")
    name = title
    note: str | None = None
    paren = _TRAILING_PAREN_RE.match(title)
    if paren and (is_open_gate or _ISO_DATE_RE.search(paren["note"])):
        name = paren["name"]
        note = _ISO_DATE_RE.sub("", paren["note"]).strip(" ,;") or None
    kind = "open_gate" if is_open_gate else "round" if round_match else "checklist"
    return {
        "id": _slug(title, used),
        "title": title,
        "name": name,
        "note": note,
        "kind": kind,
        "round": int(round_match["number"]) if round_match else None,
        "date": date_match.group(0) if date_match else None,
        "is_open_gate": is_open_gate,
        "line": line,
        "completed": 0,
        "open": 0,
        "total": 0,
        "items": [],
    }


def _empty_tasks(source_path: str) -> dict[str, Any]:
    return {
        "path": source_path,
        "title": None,
        "intro": "",
        "totals": {"completed": 0, "open": 0, "total": 0, "progress_pct": 0.0},
        "sections": [],
        "open_items": [],
        "open_gate_items": [],
    }


def parse_tasks(text: str, source_path: str = DEFAULT_TASKS_PATH) -> dict[str, Any]:
    """Parse a ``TASKS.md`` checklist into sections, items, totals and open gate items."""
    title: str | None = None
    intro: list[str] = []
    sections: list[dict[str, Any]] = []
    used: set[str] = set()
    current: dict[str, Any] | None = None
    subsection: str | None = None
    last_item: dict[str, Any] | None = None
    in_fence = False
    for line_number, raw in enumerate(text.splitlines(), start=1):
        line = raw.rstrip()
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
            last_item = None
            continue
        if in_fence:
            continue
        if line.startswith("# ") and title is None:
            title = line[2:].strip()
            continue
        if line.startswith("## "):
            current = _task_section(line[3:].strip(), line_number, used)
            sections.append(current)
            subsection = None
            last_item = None
            continue
        if line.startswith("### ") and current is not None:
            subsection = line[4:].strip()
            last_item = None
            continue
        checkbox = _CHECKBOX_RE.match(line)
        if checkbox and current is not None:
            last_item = {
                "text": checkbox["text"],
                "done": checkbox["mark"] != " ",
                "line": line_number,
                "subsection": subsection,
            }
            current["items"].append(last_item)
            continue
        if not line.strip():
            last_item = None
        elif last_item is not None and raw[:1] in (" ", "\t"):
            last_item["text"] = f"{last_item['text']} {line.strip()}"
        elif current is None:
            intro.append(line.strip())

    open_items: list[dict[str, Any]] = []
    for section in sections:
        items: list[dict[str, Any]] = section["items"]
        section["total"] = len(items)
        section["completed"] = sum(1 for item in items if item["done"])
        section["open"] = section["total"] - section["completed"]
        open_items.extend(
            {
                "text": item["text"],
                "line": item["line"],
                "section_id": section["id"],
                "section_title": section["title"],
                "is_open_gate": section["is_open_gate"],
            }
            for item in items
            if not item["done"]
        )
    total = sum(section["total"] for section in sections)
    completed = sum(section["completed"] for section in sections)
    return {
        "path": source_path,
        "title": title,
        "intro": " ".join(intro),
        "totals": {
            "completed": completed,
            "open": total - completed,
            "total": total,
            "progress_pct": round(100 * completed / total, 1) if total else 0.0,
        },
        "sections": sections,
        "open_items": open_items,
        "open_gate_items": [item for item in open_items if item["is_open_gate"]],
    }


def _split_table_row(line: str) -> list[str]:
    """Split one Markdown table row on pipes that are not escaped or inside code spans."""
    body = line.strip()
    if body.startswith("|"):
        body = body[1:]
    if body.endswith("|") and not body.endswith("\\|"):
        body = body[:-1]
    cells: list[str] = []
    buffer: list[str] = []
    in_code = False
    index = 0
    while index < len(body):
        char = body[index]
        if char == "\\" and body[index + 1 : index + 2] == "|":
            buffer.append("|")
            index += 2
            continue
        if char == "`":
            in_code = not in_code
        if char == "|" and not in_code:
            cells.append("".join(buffer).strip())
            buffer = []
        else:
            buffer.append(char)
        index += 1
    cells.append("".join(buffer).strip())
    return cells


def normalize_transfer_status(raw: str) -> str:
    """Map a ledger ``Transfer Status`` cell to ``fixed`` / ``local_fix`` / ``open``."""
    text = raw.strip().strip("*`").strip().lower()
    if text.startswith("fixed"):
        return "fixed"
    if text.startswith("implemented") or "locally" in text:
        return "local_fix"
    return "open"


def _section_lines(lines: Sequence[str], heading_prefix: str) -> list[tuple[int, str]]:
    """Return ``(line_number, text)`` for the first ``## heading`` matching ``heading_prefix``."""
    body: list[tuple[int, str]] = []
    inside = False
    in_fence = False
    target = heading_prefix.lower()
    for line_number, line in enumerate(lines, start=1):
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
        if not in_fence and line.startswith("## "):
            heading = line[3:].strip().lower()
            inside = heading == target or target in heading
            continue
        if inside:
            body.append((line_number, line))
    return body


def _parse_issue_details(lines: Sequence[str]) -> dict[str, dict[str, Any]]:
    details: dict[str, dict[str, Any]] = {}
    current: dict[str, Any] | None = None
    field: str | None = None
    in_fence = False
    for line_number, line in _section_lines(lines, "Detailed Notes"):
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        heading = _DETAIL_HEADING_RE.match(line)
        if heading:
            title = re.sub(r"\s*\(fixed\)\s*$", "", heading["title"])
            current = {"title": title, "line": line_number, "notes": {}, "extra_notes": []}
            details[heading["id"]] = current
            field = None
            continue
        if current is None:
            continue
        bullet = _DETAIL_BULLET_RE.match(line)
        if bullet:
            field = _DETAIL_LABELS.get(bullet["label"].strip().lower())
            if field is None:
                current["extra_notes"].append({"label": bullet["label"], "value": bullet["value"]})
            else:
                current["notes"][field] = bullet["value"].strip()
        elif not line.strip():
            field = None
        elif field is not None and line[:1] in (" ", "\t"):
            current["notes"][field] = f"{current['notes'][field]} {line.strip()}"
    return details


def _detail_only_item(entry_id: str, detail: Mapping[str, Any]) -> dict[str, Any]:
    """A ledger item for an entry that has a detailed-notes block but no table row yet."""
    notes = _as_dict(detail["notes"])
    date_match = _ISO_DATE_RE.search(str(notes.get("date_context") or ""))
    return {
        "id": entry_id,
        "date": date_match.group(0) if date_match else None,
        "subsystem": notes.get("candidate_transfer") or "",
        "symptom": notes.get("observed") or "",
        "workaround": notes.get("workaround") or "",
        "transfer_status": DETAIL_ONLY_TRANSFER_STATUS,
        "status": normalize_transfer_status(DETAIL_ONLY_TRANSFER_STATUS),
        "title": detail["title"],
        "has_detail": True,
        "source": "detail_only",
        "line": detail["line"],
        "detail_line": detail["line"],
        "notes": {name: notes.get(name) for name in _DETAIL_FIELDS},
        "extra_notes": detail["extra_notes"],
    }


def _empty_issue_ledger(source_path: str) -> dict[str, Any]:
    return {
        "path": source_path,
        "rule": "",
        "items": [],
        "counts": {"total": 0, **{status: 0 for status in ISSUE_STATUSES}},
        "missing_details": [],
        "missing_rows": [],
    }


def parse_issue_log(text: str, source_path: str = DEFAULT_ISSUE_LOG_PATHS[0]) -> dict[str, Any]:
    """Parse an issue/improvement ledger table and pair each id with its detailed notes block."""
    lines = text.splitlines()
    rule = next((line for line in lines if line.startswith("**Rule:**")), "")
    details = _parse_issue_details(lines)
    items: list[dict[str, Any]] = []
    for line_number, line in _section_lines(lines, "ledger"):
        if not line.lstrip().startswith("|"):
            continue
        cells = _split_table_row(line)
        entry_id = cells[0].strip("` ") if cells else ""
        if len(cells) < 6 or not _ISSUE_ID_RE.fullmatch(entry_id):
            continue
        detail = details.get(entry_id)
        notes = _as_dict(detail["notes"]) if detail else {}
        items.append(
            {
                "id": entry_id,
                "date": cells[1],
                "subsystem": cells[2],
                "symptom": cells[3],
                "workaround": cells[4],
                "transfer_status": cells[5],
                "status": normalize_transfer_status(cells[5]),
                "title": detail["title"] if detail else None,
                "has_detail": detail is not None,
                "source": "table",
                "line": line_number,
                "detail_line": detail["line"] if detail else None,
                "notes": {name: notes.get(name) for name in _DETAIL_FIELDS},
                "extra_notes": detail["extra_notes"] if detail else [],
            }
        )
    table_ids = {item["id"] for item in items}
    for entry_id, detail in details.items():
        if entry_id not in table_ids:
            items.append(_detail_only_item(entry_id, detail))
    counts = Counter(item["status"] for item in items)
    return {
        "path": source_path,
        "rule": rule.removeprefix("**Rule:**").strip(),
        "items": items,
        "counts": {
            "total": len(items),
            **{status: counts.get(status, 0) for status in ISSUE_STATUSES},
        },
        "missing_details": [item["id"] for item in items if not item["has_detail"]],
        "missing_rows": [item["id"] for item in items if item["source"] == "detail_only"],
    }


def inspect_document(repo_root: Path, rel_path: str) -> dict[str, Any]:
    """Read one repository document and report its size, headings and modified time."""
    path = repo_root / rel_path
    if not path.is_file():
        return {
            "exists": False,
            "line_count": 0,
            "char_count": 0,
            "h1_title": None,
            "h2_headings": [],
            "last_modified": None,
        }
    text = path.read_text(encoding="utf-8")
    h1: str | None = None
    h2: list[str] = []
    in_fence = False
    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
        elif in_fence:
            continue
        elif line.startswith("# ") and h1 is None:
            h1 = line[2:].strip()
        elif line.startswith("## "):
            h2.append(line[3:].strip())
    modified = datetime.fromtimestamp(path.stat().st_mtime, tz=UTC)
    return {
        "exists": True,
        "line_count": len(text.splitlines()),
        "char_count": len(text),
        "h1_title": h1,
        "h2_headings": h2,
        "last_modified": modified.isoformat(timespec="seconds"),
    }


def load_factor_space(repo_root: Path, rel_path: str) -> dict[str, Any]:
    """Read one factor space JSON and compute canonical SHA-256 + factorial counts."""
    raw_text = (repo_root / rel_path).read_text(encoding="utf-8")
    raw = _as_dict(json.loads(raw_text))
    space_id = raw.get("space_id")
    if space_id is None and raw:
        space_id = canonical_factor_space_id(raw)
    axes: list[dict[str, Any]] = []
    for axis in _as_list(raw.get("axes")):
        levels = _as_list(_as_dict(axis).get("levels"))
        axes.append(
            {
                "name": axis.get("name"),
                "default": axis.get("default"),
                "levels": levels,
                "level_count": len(levels),
                "description": axis.get("description"),
            }
        )
    counts = [axis["level_count"] for axis in axes]
    return {
        "path": rel_path,
        "name": raw.get("name"),
        "space_id": space_id,
        "format_version": raw.get("format_version"),
        "constraints": _as_list(raw.get("constraints")),
        "axes": axes,
        "axis_count": len(axes),
        "full_factorial_cells": math.prod(counts) if counts else 0,
        "full_factorial_formula": " × ".join(str(count) for count in counts),
        "oat_cells": 1 + sum(count - 1 for count in counts) if counts else 0,
        "oat_contrasts": sum(count - 1 for count in counts),
        "default_cell": {str(axis["name"]): axis["default"] for axis in axes},
    }


def load_factor_spaces(
    repo_root: Path,
    sources_cfg: Mapping[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Load configured or auto-discovered factor spaces; returns ``[]`` if none exist."""
    cfg = sources_cfg or {}
    explicit = cfg.get("factor_spaces")
    entries: list[tuple[str, str]] = []
    if isinstance(explicit, list) and explicit:
        for item in explicit:
            if isinstance(item, Mapping) and item.get("path"):
                rel = str(item["path"])
                role = str(item.get("role") or "active")
                if (repo_root / rel).is_file():
                    entries.append((rel, role))
    else:
        fs_dir_rel = str(cfg.get("factor_spaces_dir") or DEFAULT_FACTOR_SPACES_DIR)
        fs_dir = repo_root / fs_dir_rel
        if fs_dir.is_dir():
            for path in sorted(fs_dir.glob("*.json")):
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    continue
                if not isinstance(data, dict) or not isinstance(data.get("axes"), list):
                    continue
                rel = path.relative_to(repo_root).as_posix()
                role = (
                    "frozen_baseline"
                    if "baseline" in path.stem or "phase1" in path.stem
                    else "active"
                )
                entries.append((rel, role))
    spaces = [{**load_factor_space(repo_root, rel), "role": role} for rel, role in entries]
    spaces.sort(key=lambda sp: (0 if sp.get("role") == "active" else 1, str(sp.get("name") or "")))
    return spaces


def _strip_inline(text: str) -> str:
    """Drop Markdown bold markers, and the backticks around a cell that is one code span."""
    plain = text.replace("**", "").strip()
    if plain.startswith("`") and plain.endswith("`") and plain.count("`") == 2:
        plain = plain[1:-1]
    return plain


def _markdown_tables(lines: Sequence[str]) -> list[list[list[str]]]:
    """Every pipe table outside code fences: a header row followed by its body rows."""
    tables: list[list[list[str]]] = []
    current: list[list[str]] = []
    in_fence = False
    for line in [*lines, ""]:
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
        if in_fence or not line.lstrip().startswith("|"):
            if len(current) > 1:
                tables.append(current)
            current = []
            continue
        cells = _split_table_row(line)
        if not all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells):
            current.append(cells)
        elif len(current) > 1:
            header = current.pop()
            tables.append(current)
            current = [header]
    return tables


def _plan_invariants(lines: Sequence[str]) -> list[dict[str, Any]]:
    """The numbered ``N. **Title:** body`` items under the invariants heading."""
    invariants: list[dict[str, Any]] = []
    inside = False
    for line in lines:
        if line.startswith("#"):
            heading = line.lstrip("#").strip().lower()
            inside = "invariant" in heading or "contract" in heading
            continue
        item = _NUMBERED_BOLD_RE.match(line) if inside else None
        if item:
            title = item["title"].rstrip(":")
            refs = list(dict.fromkeys(_ISSUE_ID_RE.findall(line)))
            invariants.append(
                {
                    "index": int(item["index"]),
                    "title": title,
                    "detail": item["body"].strip(),
                    "issue_refs": refs,
                }
            )
    return invariants


def _empty_plan_doc(source_path: str) -> dict[str, Any]:
    return {
        "path": source_path,
        "title": None,
        "status": None,
        "doc_sync": {"title": None, "url": None, "step_version": None},
        "thesis": None,
        "mechanism_axes": [],
        "invariants": [],
        "stages": [],
        "rename_candidates": [],
    }


def parse_plan_doc(text: str, source_path: str = DEFAULT_PLAN_PATHS[0]) -> dict[str, Any]:
    """Parse an architecture plan Markdown file (thesis, axes, invariants, stages, candidates)."""
    lines = text.splitlines()
    title = next((line[2:].strip() for line in lines if line.startswith("# ")), None)
    status = next((line for line in lines if line.startswith("**Status:**")), "")
    thesis = next((line for line in lines if line.startswith("> ")), "")
    sync_match = next((m for m in map(_DOC_SYNC_RE.match, lines) if m), None)
    plan: dict[str, Any] = {
        "path": source_path,
        "title": title,
        "status": status.removeprefix("**Status:**").strip() or None,
        "doc_sync": {
            "title": sync_match["title"] if sync_match else None,
            "url": sync_match["url"] if sync_match else None,
            "step_version": (
                int(sync_match["version"]) if sync_match and sync_match["version"] else None
            ),
        },
        "thesis": _strip_inline(thesis.removeprefix("> ")) if thesis else None,
        "mechanism_axes": [],
        "invariants": _plan_invariants(lines),
        "stages": [],
        "rename_candidates": [],
    }
    for header, *rows in _markdown_tables(lines):
        kind = _strip_inline(header[0])
        for cells in rows:
            cells = [*cells, "", "", "", ""]
            first = _strip_inline(cells[0])
            if kind == "Axis":
                axis = _AXIS_CELL_RE.match(first)
                plan["mechanism_axes"].append(
                    {
                        "index": int(axis["index"]) if axis else None,
                        "title": axis["title"] if axis else first,
                        "dimension": axis["dimension"] if axis else None,
                        "question": cells[1],
                        "contrasts": cells[2],
                    }
                )
            elif kind == "Phase":
                label = re.sub(r"\s*\(Current\)$", "", first)
                plan["stages"].append(
                    {
                        "label": label,
                        "current": label != first,
                        "entry_gate": cells[1],
                        "deliverables": cells[2],
                    }
                )
            elif kind == "Candidate Name":
                plan["rename_candidates"].append(
                    {
                        "name": first,
                        "repo_slug": _strip_inline(cells[1]),
                        "rationale": cells[2],
                        "recommendation": _strip_inline(cells[3]),
                    }
                )
    return plan


def load_harness_descriptor(repo_root: Path, rel_path: str) -> dict[str, Any]:
    """Read optional public harness/runner descriptor metadata."""
    raw = _as_dict(json.loads((repo_root / rel_path).read_text(encoding="utf-8")))
    harness_id = raw.get("harness_id")
    return {
        "path": rel_path,
        "format_version": raw.get("format_version"),
        "harness_id": harness_id,
        "backend_id": f"external.{harness_id}" if harness_id else None,
        "tier": raw.get("tier"),
        "model_api": raw.get("model_api"),
        "prompt": raw.get("prompt"),
        "argv": _as_list(raw.get("argv")),
        "executables": _as_list(raw.get("executables")),
        "providers": _as_list(raw.get("providers")),
        "reasoning_efforts": list(_as_dict(raw.get("reasoning_efforts"))),
        "required_bundle_files": _as_list(raw.get("required_bundle_files")),
        "trajectory": _as_dict(raw.get("trajectory")),
        "units": _as_list(raw.get("units")),
        "tool_families": _as_dict(raw.get("tool_families")),
        "sandbox": _as_dict(raw.get("sandbox")),
    }


def _git(repo_root: Path, *args: str) -> str | None:
    """Run one read-only git query; ``None`` when git or the repository is unavailable."""
    command = ["git", "-C", str(repo_root), "--no-optional-locks", *args]
    try:
        done = subprocess.run(command, capture_output=True, text=True, check=False, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def read_git_state(repo_root: Path) -> dict[str, Any]:
    """Describe the checkout: branch, commit and which paths have uncommitted changes."""
    commit = _git(repo_root, "rev-parse", "HEAD")
    branch = _git(repo_root, "rev-parse", "--abbrev-ref", "HEAD")
    status = _git(repo_root, "status", "--porcelain", "-z")
    changed: dict[str, str] = {}
    if status is not None:
        tokens = status.split("\0")
        index = 0
        while index < len(tokens):
            token = tokens[index]
            index += 1
            if len(token) < 4:
                continue
            code, path = token[:2], token[3:]
            changed[path] = "untracked" if code == "??" else "modified"
            if code[0] in "RC":
                index += 1
    return {
        "available": commit is not None,
        "branch": branch.strip() if branch else None,
        "commit": commit.strip() if commit else None,
        "commit_short": commit.strip()[:7] if commit else None,
        "changed_paths": changed,
    }


def _doc_git_status(rel_path: str, git_state: Mapping[str, Any]) -> str:
    if not git_state["available"]:
        return "unknown"
    changed: dict[str, str] = git_state["changed_paths"]
    return changed.get(rel_path, "clean")


# --------------------------------------------------------------------------------------
# Assembly
# --------------------------------------------------------------------------------------


def _matrix_summary(batch: Mapping[str, Any]) -> dict[str, Any]:
    strategy_ids = [str(s["candidate_id"]) for s in batch["strategies"]]
    items: list[dict[str, Any]] = batch["matrix_items"]
    pass_counts = {
        candidate: sum(1 for item in items if item["results"][candidate] == "pass")
        for candidate in strategy_ids
    }
    categories = Counter(str(item["category"]) for item in items)
    return {
        "strategy_ids": strategy_ids,
        "total_items": len(items),
        "pass_counts": pass_counts,
        "category_totals": dict(categories),
        "divergent_items": sum(1 for item in items if item["has_divergence"]),
        "unanimous_pass_items": sum(
            1 for item in items if set(item["results"].values()) == {"pass"}
        ),
        "unanimous_fail_items": sum(
            1 for item in items if set(item["results"].values()) == {"fail"}
        ),
    }


def _is_external_reference(reference: object) -> bool:
    """Paths outside the repository and web links are shown as text, never checked."""
    return str(reference).startswith(_EXTERNAL_REFERENCE_PREFIXES)


def _reference_warnings(
    project: Mapping[str, Any], decisions: Sequence[Mapping[str, Any]], repo_root: Path
) -> list[str]:
    """Name every repository path the curated data points at that does not exist."""
    cited: list[tuple[str, object]] = [
        (str(decision["id"]), reference)
        for decision in decisions
        for reference in decision["references"]
    ]
    cited.extend(
        (f"mechanism axis {axis['id']}", doc)
        for axis in project["mechanism_axes"]
        for doc in axis["spec_docs"]
    )
    cited.extend(
        (f"roadmap {phase['id']}", phase["spec_doc"])
        for phase in project["roadmap"]
        if phase.get("spec_doc")
    )
    doc_sync = _as_dict(project.get("doc_sync"))
    if doc_sync.get("source_doc"):
        cited.append(("doc_sync", doc_sync["source_doc"]))
    return [
        f"{owner} references a missing path: {reference}"
        for owner, reference in cited
        if not _is_external_reference(reference) and not (repo_root / str(reference)).exists()
    ]


def _plan_drift_warnings(project: Mapping[str, Any], plan: Mapping[str, Any]) -> list[str]:
    """Compare the curated research frame with the live plan document when both exist."""
    if not plan.get("title"):
        return []
    path = str(plan["path"])
    checks: list[tuple[str, object, object]] = []
    curated_sync = _as_dict(project.get("doc_sync"))
    live_sync = _as_dict(plan.get("doc_sync"))
    if curated_sync and live_sync.get("url"):
        checks.append(("doc_sync url", curated_sync.get("url"), live_sync.get("url")))
        checks.append(
            (
                "doc_sync step_version",
                curated_sync.get("step_version"),
                live_sync.get("step_version"),
            )
        )
    if plan.get("mechanism_axes"):
        checks.append(
            (
                "mechanism_axes titles",
                [axis["title"] for axis in project["mechanism_axes"]],
                [axis["title"] for axis in plan["mechanism_axes"]],
            )
        )
    naming = _as_dict(project.get("naming"))
    if naming.get("candidates") and plan.get("rename_candidates"):
        checks.append(
            (
                "naming candidate names",
                [candidate["name"] for candidate in naming["candidates"]],
                [candidate["name"] for candidate in plan["rename_candidates"]],
            )
        )
    if plan.get("stages"):
        checks.append(
            (
                "roadmap labels",
                [phase["label"] for phase in project["roadmap"]],
                [stage["label"] for stage in plan["stages"]],
            )
        )
    return [
        f"project.yaml {label} is {curated!r} but {path} gives {live!r}"
        for label, curated, live in checks
        if curated != live
    ]


def _anchors_view(anchors: Mapping[str, Any]) -> dict[str, Any] | None:
    """Add per-entry cost and score comparisons against the anchor entry, plus a summary."""
    if not anchors:
        return None
    tasks: list[dict[str, Any]] = anchors["tasks"]
    raw_entries: list[dict[str, Any]] = anchors["entries"]
    anchor = next(entry for entry in raw_entries if entry["role"] == "anchor")
    leader = max(raw_entries, key=lambda entry: float(entry["eci_live"]))
    anchor_usd = float(anchor["total_api_usd"])
    entries = [
        {
            **entry,
            "usd_per_task": round(float(entry["total_api_usd"]) / len(tasks), 2),
            "cost_multiple_of_anchor": round(float(entry["total_api_usd"]) / anchor_usd, 1),
            "eci_live_gap_to_anchor": round(
                float(entry["eci_live"]) - float(anchor["eci_live"]), 2
            ),
        }
        for entry in raw_entries
    ]
    summary = {
        "anchor_id": anchor["id"],
        "leader_id": leader["id"],
        "entry_count": len(entries),
        "task_count": len(tasks),
        "feasible_task_count": sum(1 for task in tasks if task["feasible_on_1_2_gpu"] is True),
        "anchor_usd_per_task": round(anchor_usd / len(tasks), 2),
        "eci_blog_headroom": round(float(leader["eci_blog"]) - float(anchor["eci_blog"]), 2),
        "eci_live_headroom": round(float(leader["eci_live"]) - float(anchor["eci_live"]), 2),
        "leader_cost_multiple": round(float(leader["total_api_usd"]) / anchor_usd, 1),
    }
    return {**anchors, "entries": entries, "summary": summary}


def _sweep_view(sweep: Mapping[str, Any], space: Mapping[str, Any] | None) -> dict[str, Any]:
    """Add derived differing axes, inert axes, and counts to a planned sweep."""
    raw_cells: list[dict[str, Any]] = sweep["cells"]
    axis_names = (
        [str(axis["name"]) for axis in space["axes"]]
        if space is not None
        else list(_as_dict(raw_cells[0].get("factors"))) if raw_cells else []
    )
    factors = {str(cell["id"]): cell["factors"] for cell in raw_cells}
    baseline = next(cell["factors"] for cell in raw_cells if cell["role"] == "baseline")
    inert = _as_dict(sweep.get("inert_when_single"))
    inert_levels = set(
        _as_list(inert.get("levels")) or ([inert["level"]] if "level" in inert else [])
    )
    cells = []
    for cell in raw_cells:
        own = cell["factors"]
        is_inert = bool(inert) and own.get(inert.get("axis")) in inert_levels
        cells.append(
            {
                **cell,
                "varies": [
                    {"axis": name, "level": own[name]}
                    for name in axis_names
                    if own.get(name) != baseline.get(name)
                ],
                "inert_axes": list(inert["inert_axes"]) if is_inert else [],
            }
        )
    contrasts = [
        {
            **contrast,
            "axes": [
                name
                for name in axis_names
                if factors[contrast["baseline_cell"]].get(name)
                != factors[contrast["variant_cell"]].get(name)
            ],
        }
        for contrast in sweep["contrasts"]
    ]
    checks: list[dict[str, Any]] = sweep["verification_checks"]
    return {
        **sweep,
        "factor_space_path": space["path"] if space is not None else None,
        "axes": axis_names,
        "full_factorial_cells": space["full_factorial_cells"] if space is not None else 0,
        "cells": cells,
        "contrasts": contrasts,
        "cell_count": len(cells),
        "contrast_count": len(contrasts),
        "design_counts": dict(Counter(str(cell["design"]) for cell in cells)),
        "check_counts": dict(Counter(str(check["target"]) for check in checks)),
    }


def _count_by(entries: Sequence[Mapping[str, Any]], key: str) -> dict[str, int]:
    return dict(Counter(str(entry[key]) for entry in entries))


def _build_stats(board: Mapping[str, Any]) -> dict[str, Any]:
    tasks = board["tasks"]
    experiments = board["experiments"]
    batches: list[dict[str, Any]] = experiments["batches"]
    sweeps: list[dict[str, Any]] = experiments["planned_sweeps"]
    ea = experiments.get("external_anchors")
    ideas: list[dict[str, Any]] = board["ideas"]
    spaces: list[dict[str, Any]] = board["factor_spaces"]
    strategies = [strategy for batch in batches for strategy in batch["strategies"]]
    best = max((float(strategy["score"]) for strategy in strategies), default=0.0)
    docs: list[dict[str, Any]] = board["docs"]
    weeks: list[dict[str, Any]] = board["weekly"]["weeks"]
    active = [phase["id"] for phase in board["roadmap"] if phase["status"] == "active"]
    primary_space = board.get("factor_space")
    return {
        "tasks": {
            **tasks["totals"],
            "sections": len(tasks["sections"]),
            "open_gate_items": len(tasks["open_gate_items"]),
        },
        "issues": dict(board["issue_ledger"]["counts"]),
        "decisions": {
            "total": len(board["decisions"]),
            "by_status": _count_by(board["decisions"], "status"),
            "by_category": _count_by(board["decisions"], "category"),
            "by_milestone": _count_by(board["decisions"], "milestone"),
        },
        "ideas": {
            "total": len(ideas),
            "by_status": _count_by(ideas, "status"),
            "by_priority": _count_by(ideas, "priority"),
            "by_phase": _count_by(ideas, "phase"),
            "by_track": _count_by(ideas, "track"),
            "open_p0": sum(
                1 for idea in ideas if idea["priority"] == "P0" and idea["status"] != "backlog"
            ),
        },
        "experiments": {
            "batches": len(batches),
            "strategies": len(strategies),
            "matrix_items": sum(len(batch["matrix_items"]) for batch in batches),
            "best_score": best,
            "best_strategies": [
                str(strategy["candidate_id"])
                for strategy in strategies
                if float(strategy["score"]) == best
            ],
            "latest_batch_id": (
                max(batches, key=lambda batch: str(batch["date"]))["id"] if batches else None
            ),
            "archived_batches": sum(1 for batch in batches if batch["lifecycle"] == "archive"),
            "external_anchors": len(ea["entries"]) if isinstance(ea, Mapping) else 0,
            "planned_sweeps": len(sweeps),
            "planned_cells": sum(int(sweep["cell_count"]) for sweep in sweeps),
        },
        "docs": {
            "total": len(docs),
            "existing": sum(1 for doc in docs if doc["exists"]),
            "missing": sum(1 for doc in docs if not doc["exists"]),
            "total_lines": sum(int(doc["line_count"]) for doc in docs),
            "total_chars": sum(int(doc["char_count"]) for doc in docs),
            "external_links": len(board["external_links"]),
        },
        "factor_space": (
            {
                "axes": primary_space["axis_count"],
                "full_factorial_cells": primary_space["full_factorial_cells"],
                "oat_cells": primary_space["oat_cells"],
            }
            if isinstance(primary_space, Mapping)
            else {"axes": 0, "full_factorial_cells": 0, "oat_cells": 0}
        ),
        "factor_spaces": {
            "total": len(spaces),
            "names": [space["name"] for space in spaces],
            "active": [space["name"] for space in spaces if space["role"] == "active"],
        },
        "weekly": {"weeks": len(weeks), "latest_week_id": board["weekly"]["latest_week_id"]},
        "roadmap": {"phases": len(board["roadmap"]), "active_phase_ids": active},
    }


def _write_json(data: Mapping[str, Any], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    temp_path = out_path.with_name(f".{out_path.name}.tmp")
    temp_path.write_text(payload, encoding="utf-8")
    os.replace(temp_path, out_path)


def _pick_existing_rel_path(
    repo_root: Path, configured: object, defaults: Sequence[str]
) -> tuple[str, bool]:
    """Resolve an optional path from ``sources`` or defaults, returning ``(rel_path, exists)``."""
    if isinstance(configured, str) and configured.strip():
        rel = configured.strip()
        return rel, (repo_root / rel).is_file()
    for candidate in defaults:
        if (repo_root / candidate).is_file():
            return candidate, True
    return defaults[0], False


def _normalize_for_check(board: Mapping[str, Any]) -> dict[str, Any]:
    """Strip volatile environment/timestamp fields so ``--check`` is deterministic across OSes."""
    normalized = copy.deepcopy(dict(board))
    meta = normalized.get("meta")
    if isinstance(meta, dict):
        meta.pop("generated_at", None)
        meta.pop("repo_root", None)
        meta.pop("git", None)
    for doc in normalized.get("docs") or []:
        if isinstance(doc, dict):
            doc.pop("last_modified", None)
            doc.pop("git_status", None)
    return normalized


def build_board_data(
    repo_root: Path | None = None,
    *,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Validate curated YAML, read optional live sources gracefully, and assemble board JSON."""
    data_base = (data_dir or DEFAULT_DATA_DIR).resolve()
    root = resolve_repo_root(HUB_ROOT, data_base, repo_root)
    curated = load_curated(data_base)
    validate_curated(curated)

    sources_cfg = _as_dict(curated["project"].get("sources"))
    live_sources: list[str] = []

    tasks_rel, tasks_exists = _pick_existing_rel_path(
        root, sources_cfg.get("tasks_path"), (DEFAULT_TASKS_PATH,)
    )
    if tasks_exists:
        tasks = parse_tasks((root / tasks_rel).read_text(encoding="utf-8"), tasks_rel)
        live_sources.append(tasks_rel)
    else:
        tasks = _empty_tasks(tasks_rel)

    issue_rel, issue_exists = _pick_existing_rel_path(
        root, sources_cfg.get("issue_log_path"), DEFAULT_ISSUE_LOG_PATHS
    )
    if issue_exists:
        issues = parse_issue_log((root / issue_rel).read_text(encoding="utf-8"), issue_rel)
        live_sources.append(issue_rel)
    else:
        issues = _empty_issue_ledger(issue_rel)

    plan_rel, plan_exists = _pick_existing_rel_path(
        root, sources_cfg.get("plan_path"), DEFAULT_PLAN_PATHS
    )
    if plan_exists:
        plan_doc = parse_plan_doc((root / plan_rel).read_text(encoding="utf-8"), plan_rel)
        live_sources.append(plan_rel)
    else:
        plan_doc = _empty_plan_doc(plan_rel)

    factor_spaces = load_factor_spaces(root, sources_cfg)
    for space in factor_spaces:
        live_sources.append(str(space["path"]))

    desc_rel, desc_exists = _pick_existing_rel_path(
        root, sources_cfg.get("descriptor_path"), DEFAULT_DESCRIPTOR_PATHS
    )
    if desc_exists:
        descriptor = load_harness_descriptor(root, desc_rel)
        live_sources.append(desc_rel)
    else:
        descriptor = {}

    validate_curated(
        curated,
        issue_ids=[item["id"] for item in issues["items"]] if issue_exists else None,
        factor_spaces=factor_spaces if factor_spaces else None,
        backend_id=str(descriptor["backend_id"]) if descriptor.get("backend_id") else None,
    )

    git_state = read_git_state(root)
    project = dict(curated["project"])
    roadmap = project.pop("roadmap")
    competencies = project.pop("competencies")
    project.pop("schema_version", None)

    batches = [dict(batch) for batch in _as_list(curated["experiments"].get("batches"))]
    for batch in batches:
        batch["matrix_summary"] = _matrix_summary(batch)
    spaces_by_name = {str(space["name"]): space for space in factor_spaces}
    sweeps = [
        _sweep_view(sweep, spaces_by_name.get(str(sweep["factor_space"])))
        for sweep in _as_list(curated["experiments"].get("planned_sweeps"))
    ]

    docs: list[dict[str, Any]] = []
    for doc in sorted(
        _as_list(curated["docs_curated"].get("docs")), key=lambda entry: entry["order"]
    ):
        rel_path = str(doc["path"])
        live = inspect_document(root, rel_path)
        docs.append({**doc, **live, "git_status": _doc_git_status(rel_path, git_state)})

    external_links = sorted(
        _as_list(curated["docs_curated"].get("external_links")), key=lambda link: link["order"]
    )
    weeks = list(curated["weekly"]["weeks"])
    decisions = list(_as_list(curated["decisions"].get("decisions")))
    warnings = _reference_warnings(curated["project"], decisions, root)
    warnings.extend(_plan_drift_warnings(curated["project"], plan_doc))
    warnings.extend(
        f"{doc['path']} is listed in docs_curated.yaml but missing"
        for doc in docs
        if not doc["exists"]
    )
    warnings.extend(
        f"{entry_id} has no block under '## Detailed Notes'"
        for entry_id in issues["missing_details"]
    )
    warnings.extend(
        f"{entry_id} has detailed notes but no row in the active issue ledger table"
        for entry_id in issues["missing_rows"]
    )

    primary_space = next(
        (sp for sp in factor_spaces if sp.get("role") == "frozen_baseline"),
        factor_spaces[0] if factor_spaces else None,
    )

    data_rel_prefix = (
        data_base.relative_to(root).as_posix()
        if data_base.is_relative_to(root)
        else data_base.name
    )
    generator_rel = (
        Path(__file__).resolve().relative_to(root).as_posix()
        if Path(__file__).resolve().is_relative_to(root)
        else "scripts/sync_data.py"
    )

    board: dict[str, Any] = {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "generated_at": datetime.now(tz=UTC).isoformat(timespec="seconds"),
            "generator": generator_rel,
            "repo_name": root.name,
            "repo_mode": "standalone" if root.resolve() == HUB_ROOT.resolve() else "embedded",
            "repo_root": "." if root.resolve() == HUB_ROOT.resolve() else root.name,
            "git": {
                "available": git_state["available"],
                "branch": git_state["branch"],
                "commit": git_state["commit"],
                "commit_short": git_state["commit_short"],
                "changed_file_count": len(git_state["changed_paths"]),
            },
            "sources": {
                "curated": [f"{data_rel_prefix}/{name}" for name in CURATED_FILES],
                "live": list(dict.fromkeys([*live_sources, *(str(doc["path"]) for doc in docs)])),
            },
            "warnings": warnings,
        },
        "project": project,
        "roadmap": roadmap,
        "competencies": competencies,
        "factor_space": primary_space,
        "factor_spaces": factor_spaces,
        "plan_doc": plan_doc,
        "harness_descriptor": descriptor,
        "tasks": tasks,
        "decisions": decisions,
        "experiments": {
            "batches": batches,
            "external_anchors": _anchors_view(
                _as_dict(curated["experiments"].get("external_anchors"))
            ),
            "planned_sweeps": sweeps,
        },
        "docs": docs,
        "external_links": external_links,
        "issue_ledger": issues,
        "ideas": list(_as_list(curated["ideas"].get("ideas"))),
        "weekly": {
            "weeks": weeks,
            "latest_week_id": max(weeks, key=lambda week: str(week["date"]))["id"],
        },
    }
    board["stats"] = _build_stats(board)
    return board


def sync_board_data(
    repo_root: Path | None = None,
    out_path: Path | None = None,
    *,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Validate curated YAML, parse live sources, write and return the board data."""
    target = out_path or DEFAULT_OUT_PATH
    board = build_board_data(repo_root=repo_root, data_dir=data_dir)
    _write_json(board, target)
    return board


# --------------------------------------------------------------------------------------
# Batch scaffold
# --------------------------------------------------------------------------------------


def _read_json_file(path: Path) -> dict[str, Any]:
    try:
        return _as_dict(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return {}


def _scan_runs(inner_dir: Path) -> dict[str, list[dict[str, Any]]]:
    """Best-effort read of graded runs, keyed by full revision id."""
    runs: dict[str, list[dict[str, Any]]] = {}
    for run_dir in sorted(inner_dir.glob("w/*/runs/*")):
        manifest = _read_json_file(run_dir / "resolved_run_manifest.json")
        revision = manifest.get("harness_revision_id")
        if not isinstance(revision, str):
            continue
        report = _read_json_file(run_dir / "evaluation" / "report.json")
        records = run_dir / "attempts" / "001" / "records"
        factors = _read_json_file(records / "reported_factors.json")
        result = _as_dict(report.get("result"))
        runs.setdefault(revision, []).append(
            {
                "run_id": manifest.get("run_id"),
                "factors": _as_dict(factors.get("factors")),
                "score": _as_dict(result.get("metrics")).get("score"),
                "details": _as_dict(result.get("details")),
                "items": [_as_dict(item) for item in _as_list(report.get("items"))],
            }
        )
    return runs


def _scaffold_strategy(
    candidate: Mapping[str, Any], runs: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    todo = "TODO"
    run = runs[0] if runs else {}
    details = _as_dict(run.get("details"))
    strategy: dict[str, Any] = {
        "candidate_id": candidate.get("candidate_id"),
        "revision_id": str(candidate.get("revision_id", ""))[:12],
        "run_id": run.get("run_id") or todo,
        "topic": todo,
        "axis_label": todo,
        "factors": _as_dict(run.get("factors")) or {todo: todo},
        "score": run.get("score"),
        "passed_items": details.get("items_passed"),
        "total_items": details.get("items_total"),
        "sim_passed": details.get("rules_passed"),
        "sim_total": details.get("rules_total"),
        "browser_passed": details.get("browser_passed"),
        "browser_total": details.get("browser_total"),
    }
    remaining = [key for key in (*STRATEGY_INT_KEYS, *STRATEGY_NUMBER_KEYS) if key not in strategy]
    strategy.update(dict.fromkeys(remaining))
    strategy["native_tools"] = {"read_file": None, "write_file": None, "edit_file": None}
    strategy["pareto_frontier"] = False
    notes = [todo]
    if len(runs) > 1:
        run_ids = ", ".join(str(extra.get("run_id")) for extra in runs)
        notes.append(f"{len(runs)} runs found ({run_ids}); only the first is filled in above")
    strategy["notes"] = notes
    return strategy


def _scaffold_matrix(
    candidates: Sequence[Mapping[str, Any]], runs: Mapping[str, Sequence[Mapping[str, Any]]]
) -> list[dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        candidate_runs = runs.get(str(candidate.get("revision_id")), [])
        if not candidate_runs:
            return []
        for item in _as_list(candidate_runs[0].get("items")):
            row = rows.setdefault(
                str(item.get("item_id")),
                {
                    "item_id": item.get("item_id"),
                    "category": item.get("dimension"),
                    "label": item.get("label"),
                    "results": {},
                    "has_divergence": False,
                },
            )
            row["results"][str(candidate.get("candidate_id"))] = item.get("result")
    for row in rows.values():
        row["has_divergence"] = len(set(row["results"].values())) > 1
    return list(rows.values())


def scaffold_batch(batch_dir: Path) -> str:
    """Return a starter ``experiments.yaml`` entry for one external batch directory."""
    outer = batch_dir.expanduser().resolve()
    if not (outer / "run.yaml").is_file() and (outer.parent / "run.yaml").is_file():
        outer = outer.parent
    inner = outer / "batch"
    run_path = outer / "run.yaml"
    plan_path = inner / "taskset-batch.json"
    if not run_path.is_file() or not plan_path.is_file():
        raise FileNotFoundError(f"expected {run_path} and {plan_path}")
    run_config = _as_dict(yaml.safe_load(run_path.read_text(encoding="utf-8")))
    plan = _as_dict(json.loads(plan_path.read_text(encoding="utf-8")))

    task_set = _as_dict(run_config.get("task_set"))
    tasks = _as_list(plan.get("tasks"))
    task_ids = _as_list(_as_dict(run_config.get("select")).get("task_ids")) or [
        _as_dict(task).get("task_id") for task in tasks
    ]
    backends = _as_list(plan.get("backends")) or _as_list(run_config.get("backends"))
    backend = _as_dict(backends[0]) if backends else {}
    agent = _as_dict(backend.get("agent"))
    candidates = [_as_dict(c) for c in _as_list(plan.get("candidates"))] or [
        _as_dict(c) for c in _as_list(run_config.get("candidates"))
    ]
    runs = _scan_runs(inner)
    date_match = _BATCH_DATE_SUFFIX_RE.search(outer.name)
    todo = "TODO"
    store = Path(str(task_set.get("store", "")))

    batch: dict[str, Any] = {
        "id": outer.name,
        "title": todo,
        "lifecycle": "active",
        "milestone": todo,
        "date": "-".join(date_match.groups()) if date_match else todo,
        "phase": todo,
        "task_set": store.parent.name or todo,
        "task_id": task_ids[0] if len(task_ids) == 1 else task_ids,
        "task_revision": str(task_set.get("revision_id", ""))[:12] or todo,
        "task_family": _as_dict(tasks[0]).get("family") if tasks else None,
        "model": agent.get("model", todo),
        "route": todo,
        "backend_id": backend.get("backend_id"),
        "reasoning_effort": agent.get("reasoning_effort", todo),
        "replicates": plan.get("replicates", run_config.get("replicates")),
        "max_concurrency": plan.get("max_concurrency", run_config.get("max_concurrency")),
        "total_batch_seconds": None,
        "status": todo,
        "headline": todo,
        "fixed_controls": {
            "job_timeout_seconds": plan.get("job_timeout_seconds"),
            "execution_order": plan.get("execution_order"),
            "infrastructure_retries": plan.get("infrastructure_retries"),
            "notes": [todo],
        },
        "caveats": [{"id": todo, "severity": "medium", "title": todo, "detail": todo}],
        "external_paths": {
            "batch_dir": str(inner),
            "analysis_html": str(outer / "analysis.html"),
            "analysis_md": str(outer / "analysis.md"),
            "run_yaml": str(run_path),
        },
        "summary_kpis": [
            {"id": todo, "label": todo, "value": todo, "detail": todo, "tone": "neutral"}
        ],
        "strategies": [
            _scaffold_strategy(candidate, runs.get(str(candidate.get("revision_id")), []))
            for candidate in candidates
        ],
        "matrix_items": _scaffold_matrix(candidates, runs),
        "root_causes": [],
        "visual_review": {"summary": todo, "stills": [], "highlights": []},
        "key_takeaways": [{"id": "KT-1", "title": todo, "detail": todo}],
    }
    body = yaml.safe_dump(
        [batch], allow_unicode=True, sort_keys=False, default_flow_style=False, width=1000
    )
    header = [
        f"# Starter entry for batch {outer.name} (generated by sync_data.py --scaffold-batch).",
        "# Paste under `batches:` in data/experiments.yaml, then replace every TODO and null.",
    ]
    indented = [f"  {line}" if line else line for line in body.splitlines()]
    return "\n".join([*(f"  {line}" for line in header), *indented]) + "\n"


# --------------------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------------------


def format_summary(board: Mapping[str, Any], out_path: Path) -> str:
    """One short human-readable report of what a sync produced."""
    stats = board["stats"]
    issues = stats["issues"]
    lines = [
        f"wrote {out_path} ({out_path.stat().st_size:,} bytes)",
        f"  tasks      {stats['tasks']['completed']}/{stats['tasks']['total']} done, "
        f"{stats['tasks']['open_gate_items']} open gate item(s)",
        f"  issues     {issues['total']} entries: {issues['fixed']} fixed, "
        f"{issues['local_fix']} local_fix, {issues['open']} open",
        f"  decisions  {stats['decisions']['total']}    ideas {stats['ideas']['total']}    "
        f"weeks {stats['weekly']['weeks']}    docs {stats['docs']['existing']}"
        f"/{stats['docs']['total']}",
        f"  experiments {stats['experiments']['batches']} batch(es), "
        f"{stats['experiments']['strategies']} strategies, "
        f"{stats['experiments']['matrix_items']} matrix items",
        f"  anchors    {stats['experiments']['external_anchors']} external entries    "
        f"planned {stats['experiments']['planned_sweeps']} sweep(s), "
        f"{stats['experiments']['planned_cells']} cells",
    ]
    lines.extend(
        f"  factor space {space['name']} ({space['role']}): {space['axis_count']} axes, "
        f"{space['full_factorial_cells']} full-factorial cells, {space['oat_cells']} OAT cells"
        for space in board["factor_spaces"]
    )
    lines.extend(f"  warning: {warning}" for warning in board["meta"]["warnings"])
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync curated YAML and live repository documents into board-data.json."
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=None,
        help="repository root for live documents (auto-detected if omitted)",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        help="curated YAML directory (default: data/)",
    )
    parser.add_argument("--out", type=Path, default=None, help="output JSON path")
    parser.add_argument(
        "--check",
        action="store_true",
        help="verify curated YAML + live sources and check that output JSON is up to date",
    )
    parser.add_argument(
        "--scaffold-batch",
        type=Path,
        default=None,
        metavar="DIR",
        help="print a starter experiments.yaml entry for an external batch directory and exit",
    )
    args = parser.parse_args(argv)
    if args.scaffold_batch is not None:
        try:
            sys.stdout.write(scaffold_batch(args.scaffold_batch))
        except (OSError, ValueError) as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 2
        return 0
    out_path: Path = args.out or DEFAULT_OUT_PATH
    try:
        if args.check:
            board = build_board_data(repo_root=args.repo_root, data_dir=args.data_dir)
            if not out_path.is_file():
                print(f"error: {out_path} does not exist; run sync_data.py", file=sys.stderr)
                return 1
            existing = json.loads(out_path.read_text(encoding="utf-8"))
            if _normalize_for_check(existing) != _normalize_for_check(board):
                print(
                    f"error: {out_path} is out of date; run uv run python scripts/sync_data.py",
                    file=sys.stderr,
                )
                return 1
            print(f"ok: {out_path} is valid and up to date")
            return 0
        board = sync_board_data(repo_root=args.repo_root, out_path=out_path, data_dir=args.data_dir)
    except (BoardDataError, OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(format_summary(board, out_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
