from __future__ import annotations

import json
import re
import shutil
import threading
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.request import Request, urlopen

import pytest
import yaml

from scripts.build_static import (
    build_static_bundle,
    scan_references,
    validate_bundle,
)
from scripts.remote_server import make_remote_server
from scripts.serve import make_server
from scripts.sync_data import (
    HUB_ROOT,
    SCHEMA_VERSION,
    BoardDataError,
    build_board_data,
    canonical_factor_space_id,
    load_curated,
    parse_issue_log,
    parse_plan_doc,
    parse_tasks,
    resolve_repo_root,
    scaffold_batch,
    sync_board_data,
    validate_curated,
)


def _fetch_json(url: str, *, method: str = "GET") -> tuple[int, dict[str, Any]]:
    req = Request(url, method=method, data=b"" if method == "POST" else None)
    try:
        with urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except URLError as exc:  # pragma: no cover - surfaced clearly in test failures
        raise AssertionError(f"HTTP {method} {url} failed: {exc}") from exc


def test_build_board_data_matches_schema_v2() -> None:
    data = build_board_data(HUB_ROOT)
    assert data["meta"]["schema_version"] == SCHEMA_VERSION
    assert data["meta"]["warnings"] == []

    assert data["project"]["slug"] == "atlas-kv"
    assert data["project"]["title"].startswith("AtlasKV")
    assert len(data["roadmap"]) >= 3
    assert len(data["competencies"]) >= 4

    assert data["tasks"]["totals"]["total"] > 0
    assert (
        data["tasks"]["totals"]["completed"] + data["tasks"]["totals"]["open"]
        == data["tasks"]["totals"]["total"]
    )

    assert data["issue_ledger"]["counts"]["total"] == 6
    assert len(data["issue_ledger"]["items"]) == 6

    assert data["plan_doc"]["title"]
    assert len(data["plan_doc"]["invariants"]) >= 1

    assert data["harness_descriptor"]["backend_id"] == "external.atlas-kv-runner"

    assert data["factor_space"] is not None
    assert len(data["factor_spaces"]) == 2
    active_space = next(sp for sp in data["factor_spaces"] if sp["name"] == "atlaskv_stage0")
    assert len(str(active_space["space_id"])) == 64
    assert active_space["full_factorial_cells"] == 72

    batches = data["experiments"]["batches"]
    assert len(batches) >= 1
    assert batches[0]["matrix_summary"]["total_items"] == len(batches[0]["matrix_items"])

    assert data["stats"]["decisions"]["total"] == len(data["decisions"])
    assert data["stats"]["ideas"]["total"] == len(data["ideas"])
    assert data["stats"]["weekly"]["weeks"] == len(data["weekly"]["weeks"])


def test_canonical_factor_space_id_is_deterministic_and_key_order_independent() -> None:
    spec_a = {
        "name": "demo_space",
        "axes": [
            {"name": "alpha", "levels": [{"value": "x"}, {"value": "y"}]},
            {"name": "beta", "levels": [{"value": 1}, {"value": 2}]},
        ],
        "constraints": [{"rule": "none"}],
    }
    spec_b = {
        "constraints": [{"rule": "none"}],
        "axes": [
            {"levels": [{"value": "x"}, {"value": "y"}], "name": "alpha"},
            {"levels": [{"value": 1}, {"value": 2}], "name": "beta"},
        ],
        "name": "demo_space",
    }
    id_a = canonical_factor_space_id(spec_a)
    id_b = canonical_factor_space_id(spec_b)
    assert re.fullmatch(r"[0-9a-f]{64}", id_a)
    assert id_a == id_b


def test_resolve_repo_root_standalone_embedded_and_explicit(tmp_path: Path) -> None:
    # Standalone mode: hub_root has .git
    standalone_hub = tmp_path / "standalone-hub"
    (standalone_hub / ".git").mkdir(parents=True)
    assert resolve_repo_root(hub_root=standalone_hub) == standalone_hub.resolve()

    # Embedded mode: parent repo has .git, hub subdir does not
    parent_repo = tmp_path / "parent-repo"
    (parent_repo / ".git").mkdir(parents=True)
    embedded_hub = parent_repo / "project-board"
    embedded_hub.mkdir(parents=True)
    assert resolve_repo_root(hub_root=embedded_hub) == parent_repo.resolve()

    # YAML project.sources.repo_root override
    custom_repo = tmp_path / "custom-repo"
    custom_repo.mkdir()
    data_dir = embedded_hub / "data"
    data_dir.mkdir()
    (data_dir / "project.yaml").write_text(
        yaml.safe_dump({"title": "Demo", "sources": {"repo_root": "../../custom-repo"}}),
        encoding="utf-8",
    )
    assert resolve_repo_root(hub_root=embedded_hub, data_dir=data_dir) == custom_repo.resolve()

    # Explicit CLI override beats everything
    explicit_repo = tmp_path / "explicit-repo"
    explicit_repo.mkdir()
    assert (
        resolve_repo_root(
            hub_root=embedded_hub,
            data_dir=data_dir,
            explicit_root=explicit_repo,
        )
        == explicit_repo.resolve()
    )


def test_graceful_fallback_when_optional_live_files_absent(tmp_path: Path) -> None:
    mini_hub = tmp_path / "mini-hub"
    shutil.copytree(HUB_ROOT / "data", mini_hub / "data")

    # Point project.yaml sources to nonexistent live docs and strip external doc/plan refs
    project_cfg = yaml.safe_load((mini_hub / "data" / "project.yaml").read_text(encoding="utf-8"))
    project_cfg["sources"] = {
        "tasks_path": "NONEXISTENT_TASKS.md",
        "issue_log_path": "NONEXISTENT_ISSUES.md",
        "plan_path": "NONEXISTENT_PLAN.md",
        "factor_spaces_dir": "missing_spaces",
        "descriptor_path": "missing_descriptor.json",
    }
    project_cfg.pop("doc_sync", None)
    (mini_hub / "data" / "project.yaml").write_text(yaml.safe_dump(project_cfg), encoding="utf-8")

    # Strip factor_space/issue_refs/backend_id strict refs from experiments for standalone check
    exp_cfg = yaml.safe_load((mini_hub / "data" / "experiments.yaml").read_text(encoding="utf-8"))
    for sweep in exp_cfg.get("planned_sweeps", []):
        for chk in sweep.get("verification_checks", []):
            chk.pop("issue_refs", None)
    for batch in exp_cfg.get("batches", []):
        batch.pop("backend_id", None)
        for strat in batch.get("strategies", []):
            strat.pop("backend_id", None)
    (mini_hub / "data" / "experiments.yaml").write_text(
        yaml.safe_dump(exp_cfg), encoding="utf-8"
    )

    board = build_board_data(mini_hub, data_dir=mini_hub / "data")
    assert board["tasks"]["totals"]["total"] == 0
    assert board["issue_ledger"]["counts"]["total"] == 0
    assert board["harness_descriptor"] == {}
    assert board["factor_space"] is None
    assert board["factor_spaces"] == []
    assert board["plan_doc"]["title"] is None


def test_validate_curated_rejects_bad_status_and_unknown_issue_ref() -> None:
    curated = load_curated(HUB_ROOT / "data")
    curated["decisions"]["decisions"][0]["status"] = "bogus_status"
    with pytest.raises(BoardDataError, match="not one of accepted"):
        validate_curated(curated)

    clean = load_curated(HUB_ROOT / "data")
    clean["experiments"]["planned_sweeps"][0]["verification_checks"][0]["issue_refs"] = [
        "ISS-999"
    ]
    with pytest.raises(BoardDataError, match="unknown issue"):
        validate_curated(clean, issue_ids={"ISS-001", "ISS-002"})


def test_parsers_handle_tasks_issues_and_plan_markdown() -> None:
    tasks = parse_tasks(
        "# Tasks\n\n## Done\n- [x] Ship hub\n\n## Open\n- [ ] Add dark-mode polish\n",
        "TASKS.md",
    )
    assert tasks["totals"]["total"] == 2
    assert tasks["totals"]["completed"] == 1
    assert tasks["totals"]["open"] == 1
    assert tasks["totals"]["progress_pct"] == 50.0
    assert len(tasks["open_items"]) == 1

    issues = parse_issue_log(
        "## Ledger\n\n"
        "| ID | Date | Subsystem | Symptom | Workaround | Transfer Status |\n"
        "| :--- | :--- | :--- | :--- | :--- | :--- |\n"
        "| ISS-001 | 2026-10-01 | Cache | Cache key bug | Purge | **Fixed** (done) |\n"
        "| ISS-002 | 2026-10-02 | Retry | Timeout retry | Manual | **Open** |\n",
        "ISSUES.md",
    )
    assert issues["counts"] == {"total": 2, "fixed": 1, "local_fix": 0, "open": 1}

    plan = parse_plan_doc(
        "# Plan\n\n> **Thesis:** Keep mechanisms orthogonal.\n\n"
        "### Stage 0 Invariants (Do Not Break)\n\n1. **Manifest first:** Always record manifest.\n",
        "PLAN.md",
    )
    assert plan["title"] == "Plan"
    assert "orthogonal" in str(plan["thesis"])
    assert len(plan["invariants"]) == 1
    assert plan["invariants"][0]["title"] == "Manifest first"


def test_sync_board_data_writes_deterministic_json(tmp_path: Path) -> None:
    out_a = tmp_path / "a.json"
    out_b = tmp_path / "b.json"
    sync_board_data(HUB_ROOT, out_a)
    sync_board_data(HUB_ROOT, out_b)
    assert out_a.read_text(encoding="utf-8") == out_b.read_text(encoding="utf-8")


def test_scaffold_batch_generates_yaml(tmp_path: Path) -> None:
    batch_outer = tmp_path / "demo_batch-20260420"
    inner = batch_outer / "batch"
    run_dir = inner / "w" / "00" / "runs" / "cand-a"
    records_dir = run_dir / "attempts" / "001" / "records"
    eval_dir = run_dir / "evaluation"
    records_dir.mkdir(parents=True)
    eval_dir.mkdir(parents=True)

    (batch_outer / "run.yaml").write_text(
        yaml.safe_dump(
            {
                "task_set": {"store": "/tmp/demo_store/v1", "revision_id": "abcdef1234567890"},
                "select": {"task_ids": ["task_alpha"]},
                "backends": [
                    {"backend_id": "external.atlas-kv-runner", "agent": {"model": "demo-m"}}
                ],
            }
        ),
        encoding="utf-8",
    )
    (inner / "taskset-batch.json").write_text(
        json.dumps(
            {
                "tasks": [{"task_id": "task_alpha", "family": "cache"}],
                "backends": [
                    {"backend_id": "external.atlas-kv-runner", "agent": {"model": "demo-m"}}
                ],
                "candidates": [{"candidate_id": "cand-a", "revision_id": "rev-111"}],
            }
        ),
        encoding="utf-8",
    )
    (run_dir / "resolved_run_manifest.json").write_text(
        json.dumps(
            {"run_id": "run-1", "candidate_id": "cand-a", "harness_revision_id": "rev-111"}
        ),
        encoding="utf-8",
    )
    (records_dir / "reported_factors.json").write_text(
        json.dumps({"factors": {"cache_policy": "adaptive"}}),
        encoding="utf-8",
    )
    (eval_dir / "report.json").write_text(
        json.dumps(
            {
                "result": {
                    "metrics": {"score": 0.9},
                    "details": {"items_passed": 9, "items_total": 10},
                },
                "items": [{"item_id": "i1", "dimension": "io", "result": "pass"}],
            }
        ),
        encoding="utf-8",
    )

    rendered = scaffold_batch(batch_outer)
    parsed = yaml.safe_load(rendered)
    assert isinstance(parsed, list)
    assert parsed[0]["id"] == "demo_batch-20260420"
    assert parsed[0]["date"] == "2026-04-20"
    assert parsed[0]["strategies"][0]["candidate_id"] == "cand-a"
    assert parsed[0]["strategies"][0]["score"] == 0.9


def test_build_static_bundle_and_site_dir(tmp_path: Path) -> None:
    data_path = tmp_path / "board-data.json"
    sync_board_data(HUB_ROOT, data_path)

    single_out = tmp_path / "dist" / "hub.html"
    site_dir = tmp_path / "dist" / "site"
    result_path = build_static_bundle(
        web_dir=HUB_ROOT / "web",
        data_path=data_path,
        out_path=single_out,
        site_dir=site_dir,
    )
    assert result_path == single_out
    html = single_out.read_text(encoding="utf-8")
    validate_bundle(html)
    refs = scan_references(html)
    assert refs["stylesheet_hrefs"] == []
    assert refs["script_srcs"] == []
    assert refs["inline_scripts"] > 0
    assert (site_dir / "index.html").is_file()
    assert (site_dir / "data" / "board-data.json").is_file()


def test_serve_and_remote_server_endpoints(tmp_path: Path) -> None:
    out_path = tmp_path / "board-data.json"
    sync_board_data(HUB_ROOT, out_path)
    site_copy = tmp_path / "web"
    shutil.copytree(HUB_ROOT / "web", site_copy)
    shutil.copyfile(out_path, site_copy / "data" / "board-data.json")

    local_srv = make_server(
        "127.0.0.1",
        0,
        web_dir=site_copy,
        repo_root=HUB_ROOT,
        data_dir=HUB_ROOT / "data",
        data_out_path=site_copy / "data" / "board-data.json",
        quiet=True,
    )
    local_thread = threading.Thread(target=local_srv.serve_forever, daemon=True)
    local_thread.start()
    try:
        port = local_srv.server_address[1]
        status, payload = _fetch_json(f"http://127.0.0.1:{port}/api/sync", method="POST")
        assert status == 200
        assert payload["ok"] is True
        assert payload["stats"]["decisions"]["total"] > 0

        with urlopen(f"http://127.0.0.1:{port}/index.html", timeout=5) as resp:
            assert resp.status == 200
            assert "Team Project Hub" in resp.read().decode("utf-8")
    finally:
        local_srv.shutdown()
        local_srv.server_close()

    remote_srv = make_remote_server(
        "127.0.0.1",
        0,
        site_dir=site_copy,
        service_name="atlas-hub-test",
        quiet=True,
    )
    remote_thread = threading.Thread(target=remote_srv.serve_forever, daemon=True)
    remote_thread.start()
    try:
        rport = remote_srv.server_address[1]
        status, health = _fetch_json(f"http://127.0.0.1:{rport}/api/health")
        assert status == 200
        assert health["ok"] is True
        assert health["service"] == "atlas-hub-test"

        status, synced = _fetch_json(f"http://127.0.0.1:{rport}/api/sync", method="POST")
        assert status == 200
        assert synced["ok"] is True
    finally:
        remote_srv.shutdown()
        remote_srv.server_close()


def test_repo_has_zero_cdns_banned_terms_or_local_user_paths() -> None:
    index_html = (HUB_ROOT / "web" / "index.html").read_text(encoding="utf-8")
    styles_css = (HUB_ROOT / "web" / "styles.css").read_text(encoding="utf-8")
    ext_url_re = re.compile(r"https?://(?!www\.w3\.org/2000/svg)")
    assert not ext_url_re.search(index_html), "Unexpected external URL in web/index.html"
    assert not ext_url_re.search(styles_css), "Unexpected external URL in web/styles.css"

    banned_group_re = re.compile(r"\b" + "ar" + r"ms?\b", re.IGNORECASE)
    local_user_prefix = "/User" + "s/"
    scan_dirs = ("data", "example_docs", "scripts", "tests", "web")
    files_to_scan = [
        HUB_ROOT / "README.md",
        HUB_ROOT / "DATA_CONTRACT.md",
        HUB_ROOT / "TASKS.md",
        HUB_ROOT / "pyproject.toml",
    ]
    for folder in scan_dirs:
        for path in (HUB_ROOT / folder).rglob("*"):
            if path.is_file() and path.suffix in {
                ".py",
                ".sh",
                ".yaml",
                ".json",
                ".md",
                ".html",
                ".css",
                ".js",
                ".toml",
            }:
                files_to_scan.append(path)

    for file_path in files_to_scan:
        content = file_path.read_text(encoding="utf-8")
        assert not banned_group_re.search(content), f"Banned terminology in {file_path}"
        assert local_user_prefix not in content, f"Local home path leak in {file_path}"
