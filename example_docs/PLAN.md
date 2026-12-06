# AtlasKV Stage 0 Architecture Plan

**Status:** Active Stage 0 implementation specification (CPU-only simulation & offline E2E).
**Sync Doc:** [`AtlasKV Project Spec`](https://example.com/atlaskv/spec) (`stepVersion` 42).

## 1. Research Question & Orthogonal Axes

> Under strictly matched token (raw and cache-weighted), memory, and wall-time budgets, what KV-cache scheduling, persistent memory, and verification mechanisms enable multi-step agents to outperform single-pass, restarted-single, and oracle Best-of-*k* baselines?

| Axis | Research Question | Stage 0–2 Contrasts |
| --- | --- | --- |
| **1. Prefix & KV-Cache Scheduling (Space)** | How should stable prompt prefixes and chunked repository state be scheduled to avoid prefix breaks? | `cache_policy`: `none` vs `static_prefix` vs `chunked_kv_reuse` |
| **2. Cross-Step Memory & Compaction (Time)** | Which memory substrate preserves verified discoveries across context resets without poisoning later turns? | `memory_strategy`: `sliding_window` vs `structured_ledger` vs `hybrid_compaction` |
| **3. Verification & Execution Topology (Division of Labor)** | Does separating planning/execution from an isolated three-state verifier reduce false positives? | `execution_topology`: `single_loop` vs `restarted_single` vs `planner_verifier` |

## 2. Critical Contract & Correctness Invariants

1. **Invariant L0 Prefix (`ISS-001`):** System kernel and tool definitions remain byte-identical across turns so `prefix_breaks` stays zero on static prefixes.
2. **Restarted-Single Parity (`ISS-002`):** `restarted_single` resets conversation history every `K` turns while preserving workspace edits and the verified `ExperimentLedger` on disk.
3. **Provenance-Gated Ledger Writes (`ISS-003`):** Only `confirmed` verifier verdicts may append accepted findings to shared memory, preventing unverified hallucination cascades.
4. **Dual-Accounting Token Telemetry (`ISS-004`):** Log both raw prompt/completion tokens and cache-weighted effective cost on every model turn.
5. **Deterministic Sandbox Isolation (`ISS-005`):** Worker rollouts execute in isolated temporary directories and promote patches only after passing the serialized evaluation lock.
6. **Soft-Budget Graceful Wrap-Up (`ISS-006`):** Reserve a wrap-up margin so runs terminate with exit code `0` and stay inside the evaluation denominator.

## 3. Staged Roadmap (CPU-First)

| Phase | Entry Gate | Key Deliverables |
| --- | --- | --- |
| **Frozen Foundation** | Complete | Static L0 baseline (`factor_space_baseline.json`), 4-configuration pilot on `kv-micro-bench`, >96% cache hit rate verified |
| **Stage 0 (Current)** | 0 GPU (local CPU + mock runner) | 5-axis `factor_space_active.json`, 9-cell ablation matrix, hardened evaluator, and interactive Project Hub |
| **Stage 1** | 1–2× A100/H100 queue slot | Single-pass & restarted-single anchor calibration on `LongHorizon-Agent Bench` |
| **Stage 2** | Anchor calibration verified | Full matched-budget controlled ablations reported with Quality-vs-Wall-Time curves ($T^*$) |

## 4. Naming & Scope Alignment

| Candidate Name | Suggested Repo Slug | Rationale | Recommendation |
| --- | --- | --- | --- |
| **AtlasKV** | `atlas-kv` | Highlights structured KV-cache scheduling and context mapping for multi-step agents | **Confirmed** |
| **PrefixLedger** | `prefix-ledger` | Emphasizes prefix stability paired with provenance-gated memory | Runner-up |
| **CacheSweep** | `cache-sweep` | Focuses on experimental sweeps over cache policies | Alternative |
