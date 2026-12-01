---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/scripts/run.ts
supersedes: docs/log/2026-12-01-x22-decision-default-spend-root.md
---

**What.** The spend root defaults to `<home>/.engram/spend`, made on first use, and `ENGRAM_SPEND_ROOT` overrides it, absolute and existing, as before. The cap comes from a config's `spend_cap_usd` or `ENGRAM_SPEND_CAP_USD`, the lower when both. New: with no cap the record is best effort. A root that cannot be made, a relative or missing named root, an unreadable ledger, or a failed write gives one warning, and the run goes on as on main. Under a cap each of these refuses, exit 2 (a failed write stops the run).

**Why.** The verifier's point 2: with no cap set, a live run must behave as main did, and the home default made every live run touch the root.

**Result.** `openLiveSpend` and `SpendCap.record`; four tests, each mutation caught.

**Consequence.** An uncapped run's spend can go unrecorded when the root is broken; it says so, and the pilots run capped.
