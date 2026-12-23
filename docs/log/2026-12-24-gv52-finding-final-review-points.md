---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - packages/core/src/log/cut.ts
  - packages/core/src/plane/read.ts
  - packages/cli/src/tools/local.ts
  - research/analysis/freeze.py
  - research/configs/judge-check-table.json
  - research/analysis/judge_check.py
  - packages/runner/src/guard-models.ts
supersedes: none
---

**What.** The final reviews' non-blocking points. cut.ts `personPartsSealed` calls a GV18-layout segment's label "in plain"; a message naming the old layout would be clearer. The segment-label decision entry and GV52.md's Paths named chain.ts, which the diff leaves unchanged. `candidatesOf` keeps only the first of two case-twin spellings in one call, a stated limit. local.ts `unmake` stops on `samePath` (low risk). `check_source_paths` lacks a config-path test. freeze.py's EXCLUDED_KEYS leaves judge-check-table.json's `how_to` out of the hash, so its note can say `<outside the repository>` before the freeze. The triage omits gv4-finding-registered-bytes and gv5-finding-merge-rebase (no open point). The GV4 corrected entry replaced its original's Consequence. GV50's refusal of `audit verify` without the operator key also blocks the checks that need none. For PC19: print `guardPromptSha256` per arm; check `guard.kind` in `parse_guard_session`.

**Why.** Nothing blocking: probes on both backends passed.

**Result.** Recorded.

**Consequence.** PC19 and the next follow-up card take them.
