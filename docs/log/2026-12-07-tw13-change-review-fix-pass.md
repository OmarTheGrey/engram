---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/XXXX-ask-the-twin-as-the-asker.md
  - packages/core/src/plane/twin.ts
  - packages/cli/src/tui/screens/profile.ts
  - docs/design/screens/twin-ask.ansi
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Card TW13's review fix pass, rebased onto main at de9602f8 (cards TW12 and TW8). Closed: 1, the log names the person asked, the asker never sees it; 2, the ADR states that opt-outs gate writes, so earlier granted items still answer, card TW11's withhold the read-side control; 3, card TW14 shows the trimmed reason; 4, decision 4 judges "ended" and "not yet valid" at the ask, `valid_at` reading as of then; 5, the palette's `--review` ranking restored (the entry's summary no longer matches it) and the strict test back; 6, both profile buttons on one row, nothing cut, two new captures (`twin-ask`, `twin-ask-refused`); 7, `--as` must be a principal id, and the head line explains itself.

**Why.** The independent review.

**Result.** Consistency rows renumbered R11, I12 and S21 (182 pairs). Pilot-run code edited: `read.ts`, `read-reason.ts`, `plane.ts`. Registered bytes: h1-gate-mutation-audit rerun equal; only h1-leakage moved.

**Consequence.** Ready for merge.
