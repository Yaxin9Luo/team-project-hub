# AtlasKV Research Vision

## Thesis

Long-horizon coding and systems agents spend most of their token budget re-reading stable context or repeating failed hypotheses after context truncation. **AtlasKV** investigates whether explicit prefix scheduling, verified cross-step memory, and decoupled verification outperform single-pass and restarted-single baselines under strictly matched token and wall-time budgets.

## Five Engineering Competency Pillars

1. **Prefix & KV-Cache Engineering**: Keep system instructions, tool schemas, and immutable repository snapshots byte-aligned to sustain >95% prefix cache hit rates across long trajectories.
2. **Context Lifecycle & Compaction**: Prevent context rot by separating immutable evidence ledgers from rolling working memory.
3. **Multi-Session & Restart Scheduling**: Measure whether periodic fresh-context restarts (`restarted-single`) capture most gains without multi-agent coordination overhead.
4. **Independent Verification Gates**: Require isolated verification evidence before promoting patches or writing accepted findings to shared memory.
5. **Evaluation Rigor & Anti-Gaming**: Enforce matched raw/cache-weighted budgets, hidden invariance tests, and zero-artifact Git hygiene.
