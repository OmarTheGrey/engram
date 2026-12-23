---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/conventions/documentation.md
  - docs/log/2026-12-23-gv47-change-review-fixes-corrected.md
  - docs/log/2026-12-23-gv4-change-review-fixes-corrected.md
  - docs/log/2026-12-23-gv40-measurement-leakage-corrected.md
supersedes: none
---

**What.** The research-side review found this card's two correcting finding entries with `supersedes: none`. The documentation convention's rule 5 makes a correction a new entry whose `supersedes` names the old one, so the old one drops out of every draft; as written, `make thesis` still carried card GV47's "Pilot-run code edited: none" and unreachable commit, card GV4's PR.md citation and card GV40's "claims ledger regenerated".

**Why.** A finding that describes an error does not remove it from the drafts; only a superseding entry of the original's type does.

**Result.** Three entries now supersede the originals whole, each of its original's type (two changes, one measurement), and the two findings point to them. The register was regenerated, since a measurement entry it names changed.

**Consequence.** A correction is always a superseding entry.
