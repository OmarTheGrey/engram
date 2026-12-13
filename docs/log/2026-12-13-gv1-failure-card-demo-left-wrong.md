---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV1.md
supersedes: none
---

**What.** The first build logged that the card's demonstration could not run (`team:eng`, no log on disk, the question finding nothing) but left the card's line as it was.

**Why.** A finding entry was written in place of the correction.

**Result.** The card's line is rewritten to commands that run as written in an empty folder, checked by running them, and names card GV5's word match as what makes a natural question work (finding 3).

**Consequence.** None beyond the fix.
