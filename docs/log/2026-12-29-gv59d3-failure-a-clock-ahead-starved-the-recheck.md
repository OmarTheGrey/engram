---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/store-marks.ts
  - packages/core/test/unit/plane/store-marks.test.ts
supersedes: none
---

**What.** A part of a store read while the clock was ahead was dated in the future, and a one-shot command then never chose it to be read again.

**Why.** Each command reads again the part read longest ago. A date in the future is never the oldest.

**Result.** Such a part now counts as read longest ago, for a share, for a server's ten minutes and for the day after which commands read a store whole. The planted fault is caught by three tests.

**Consequence.** Every bound of ADR 0077 holds whatever the clock did before. A time read from a table is a claim like any other.
