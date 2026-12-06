# AtlasKV Readiness & Hardening Checklist

Source: Stage 0 architecture review and local scheduler verification.

## Scheduler & KV-Cache Core (`atlaskv/`)

- [x] Freeze L0 domain-neutral system kernel (~110 tokens) for invariant prefix SHA
- [x] Deterministic chunked KV prefix serializer with byte-exact boundary checks
- [x] `single_restarted` segment checkpointing preserving disk ledger across resets
- [x] Structured append-only `ExperimentLedger` with verifier provenance gate
- [x] Exit code `0` on budget/turn limits so every completed rollout stays in the denominator

## Factor Space & Evaluator Hardening

- [x] Define unconstrained 5-axis `factor_space_active.json` (72 full-factorial / 9 planned cells)
- [x] Implement tamper-evident micro-bench evaluator with hidden invariance seeds
- [x] Verify untouched workspace yields `score = 0.0` and fails admission gate

## Round 2 — Telemetry & Budget Audit (2026-11-28)

- [x] Emit per-segment `prefix_hit_rate` and `uncached_tokens` into `telemetry.jsonl`
- [x] Add soft-budget graceful wrap-up before hitting hard ceiling
- [x] Cross-check `restarted-single` segment transitions for zero spurious prefix breaks

## Open (Pre-Live Gate awaiting team sign-off)

- [ ] Freeze 9-cell Stage 0 matrix and approve canary token ceiling before live API sweep
- [ ] Confirm GPU cluster queue allocation for Stage 1 `LongBench-Agent` calibration
