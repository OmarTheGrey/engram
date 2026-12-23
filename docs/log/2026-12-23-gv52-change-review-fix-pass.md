---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/log/cut.ts
  - packages/core/src/log/chain.ts
  - research/scripts/judge_check.py
  - packages/runner/src/live.ts
  - docs/tasks/GV52.md
supersedes: none
---

**What.** Both reviews' findings closed. Product side: candidates matched as stored in either case, the sealed-label key taken out only in the segment verifier (both blocking, failing tests first); AGENTS.md's hook limit reworded; the receipt, segment-label and triage wording. Research side: three superseding entries for the false originals (blocking); `check_source_paths` normalises and refuses a leading `~`; `JC_SOURCE_RUN` and the template check's docstring reworded; status counts and GV18's merge numbers.

**Why.** The independent reviews of 2026-12-23.

**Result.** Left for PC19: `parse_guard_session`'s `guard.kind` check and the shared `_place` of 4; judge-check-table.json's note, a thesis config under the freeze's hash. Pilot-run code edited: read.ts, cut.ts, chain.ts (the strip removed), live.ts (a comment). Registered bytes: replays and rows rerun.

**Consequence.** Gates on 4cd40a032, each exit 0: make test-invariants, make lint, make lint-docs, make api-check, cmp, the targeted tests on both backends (348 passed), the 19 replays and the GateMem bench (zero new calls).
