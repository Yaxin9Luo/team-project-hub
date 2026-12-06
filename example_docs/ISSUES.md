# AtlasKV Issue & Improvement Ledger

This file tracks concrete bugs, telemetry gaps, and runner edge cases discovered during AtlasKV development.

**Rule:** Reproduce and log here first; keep runner fixes domain-neutral and verify with regression tests before closing.

## Active Issue Ledger

| ID | Date | Subsystem / Surface | Symptom / Impact | Workaround in `AtlasKV` | Transfer Status |
| --- | --- | --- | --- | --- | --- |
| `ISS-001` | 2026-11-15 | Prefix serializer (`atlaskv/prefix.py`) | Dynamic timestamps inside tool descriptions invalidated KV cache prefixes on every turn | Moved timestamps out of system/tool schema into per-turn user metadata | Fixed in upstream runner (`v0.4.1`) |
| `ISS-002` | 2026-11-19 | Segment tracker (`atlaskv/restarted.py`) | Context reset in `restarted_single` reset global `step_index` to 0 and collided with prior segment telemetry | Scoped `step_index` monotonically across segments with explicit `segment_id` | Implemented & verified locally |
| `ISS-003` | 2026-11-22 | Ledger writer (`atlaskv/memory.py`) | Unverified worker hypotheses were written directly to `ExperimentLedger`, poisoning subsequent restarts | Added three-state verifier provenance gate (`confirmed` / `false_positive` / `inconclusive`) | Fixed in upstream runner (`v0.4.2`) |
| `ISS-004` | 2026-11-25 | Token accounting (`atlaskv/telemetry.py`) | Cached-read tokens were omitted from cost summary, skewing `chunked_kv_reuse` comparisons | Emitted dual raw + cache-weighted token fields per call | Implemented & verified locally |
| `ISS-005` | 2026-11-28 | Workspace staging (`atlaskv/sandbox.py`) | Concurrent workers shared `/tmp/work` lockfile and intermittently overwrote staged patches | Per-rollout `mkdtemp` staging copy promoted atomically under `EvalLock` | Logged (open) |
| `ISS-006` | 2026-12-01 | Budget guard (`atlaskv/budget.py`) | Hard budget errors exited non-zero and dropped slow configurations from pass-rate denominators | Added soft-budget wrap-up margin exiting cleanly with code `0` | Logged (open) |

## Detailed Notes

### ISS-001 — Dynamic timestamps broke KV prefix caching (fixed)

- **Date / Context:** 2026-11-15, `foundation_prefix_v1_20261118` pilot diagnostics
- **Observed behavior:** Cache hit rate dropped to 12% whenever system prompt metadata included wall-clock timestamps.
- **Expected behavior:** Static L0 prefix and tool schemas remain byte-identical across turns.
- **Workaround:** Strip volatile timestamps from system headers; append turn metadata only to the latest message.
- **Candidate selective transfer:** `runner/prefix_guard.py` (prefix hash assertion).
- **Resolution:** Fixed in `v0.4.1`; verified `prefix_breaks = 0` on static prefix configurations.

### ISS-002 — Segment step indexing collision on `restarted_single`

- **Date / Context:** 2026-11-19, `restarted_single` multi-segment prototype test
- **Observed behavior:** Segment 2 overwrote Segment 1 records in trajectory JSONL because `step_index` restarted at `0`.
- **Expected behavior:** Global monotonic `step_index` paired with per-segment `segment_id`.
- **Workaround:** Rebase `step_index` using checkpoint counter on restart.
- **Candidate selective transfer:** `runner/trajectory_writer.py`.

### ISS-003 — Unverified worker writes poisoned `ExperimentLedger` (fixed)

- **Date / Context:** 2026-11-22, `planner_verifier` ablation dry run
- **Observed behavior:** A worker recorded a false speedup before running full validation; subsequent restarts trusted the entry.
- **Expected behavior:** Only verified entries (`confirmed`) with an evidence digest enter the accepted ledger.
- **Workaround:** Block direct worker writes; require verifier signature.
- **Candidate selective transfer:** `runner/ledger_gate.py`.
- **Resolution:** Fixed in `v0.4.2` with provenance metadata (`writer_id`, `verdict_status`, `evidence_ref`).

### ISS-004 — Missing cached-read token breakdown in telemetry

- **Date / Context:** 2026-11-25, dual-budget accounting review
- **Observed behavior:** Gateway usage summary only logged `prompt_tokens` without separating `cached_tokens`.
- **Expected behavior:** Separate `cached_tokens`, `uncached_tokens`, and `completion_tokens` for cache-weighted pricing.
- **Workaround:** Parse provider-specific `prompt_tokens_details.cached_tokens` in client adapter.
- **Candidate selective transfer:** `runner/metering_adapter.py`.

### ISS-005 — Staging directory race under parallel worker rollouts

- **Date / Context:** 2026-11-28, parallel `planner_verifier` stress test (`concurrency=4`)
- **Observed behavior:** Two workers occasionally collided on the shared temp build directory.
- **Expected behavior:** Fully isolated staging directories per worker rollout.
- **Workaround:** Allocate unique `tempfile.TemporaryDirectory` per worker and serialize promotion via `EvalLock`.
- **Candidate selective transfer:** `runner/sandbox_isolation.py`.

### ISS-006 — Hard budget cutoff drops slow configurations from denominator

- **Date / Context:** 2026-12-01, Stage 0 evaluation protocol audit
- **Observed behavior:** Configurations hitting the hard token cap exited with code `1` and were excluded from sweep averages.
- **Expected behavior:** Soft budget margin triggers graceful wrap-up and exit `0` so all runs remain graded.
- **Workaround:** `--soft-token-budget` reserves 5% budget for final summary and verification.
- **Candidate selective transfer:** `runner/budget_enforcement.py`.
