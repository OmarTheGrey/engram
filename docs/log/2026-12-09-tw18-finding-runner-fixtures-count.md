---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - Makefile
  - docs/log/2026-12-09-tw18-change-hold-for-owner.md
supersedes: none
---

**What.** `RUNNER_FIXTURES` names 14 configs, not 12: the change entry's first check read the Makefile's list with `head` and missed `d4-drift-fixture` and `tw-extract-fixture`. The review replayed all 14, byte-identical to the base apart from `run.json`'s fingerprint; the fix pass replays all 14 again.

**Why.** A truncated listing.

**Result.** The change entry corrected; the 14 replays are in the fix pass's gates.

**Consequence.** Count a Makefile list with `grep -c`, never by a truncated print.
