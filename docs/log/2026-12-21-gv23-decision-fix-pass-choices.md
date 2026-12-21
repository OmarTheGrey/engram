---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV23
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/server/src/export.ts
  - packages/cli/src/commands.ts
  - fixtures/guard-stats/slo-agreement.json
supersedes: docs/log/2026-12-14-gv23-decision-slo-words.md
---

**What.** Choices of the fix pass. `--slo` sets the served time's p50 and p99 against the level and each stage's median against its share, as card GV2's table does; one fixture holds both sides to it. Unmeasured deadline and overload counts are JSON nulls, printed "not yet measured (card GV7)" and "(card GV22)". `engram guard stats for release` stays a question; `stats` alone is the subcommand. The export flush runs in the next turn after the answer, coalesced; close flushes what is pending. Stage span ids are slices of one sha512.

**Why.** Each keeps one reading: GV2's rule, no fake zeros, the old guard form, nothing on the response path.

**Result.** Tests count each: plumbing built, bounds read, hash slices, `Date.parse` calls.

**Consequence.** An abrupt kill loses at most one turn's spans; the log keeps the decisions.
