---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/journal.ts
  - packages/runner/src/spend-cap.ts
supersedes: docs/log/2026-12-01-x22-finding-replay-deleted-the-live-ledger.md
---

**What.** A `REPLAY=1` run still writes into the live run's folder and replaces its usage.jsonl, as before this card; the cap no longer reads that file, so the replay takes nothing from the count.

**Why.** The spend root (the decision on the shared spend root) records each live call outside every run folder as it returns, so no later run in any folder can remove it.

**Result.** The keep-aside of a paid ledger (`spent-<k>.usage.jsonl`) is removed: with no cap set, nothing in a run folder changes from main.

**Consequence.** A live run's own usage.jsonl stays a per-run record only; the spend root is the programme's.
