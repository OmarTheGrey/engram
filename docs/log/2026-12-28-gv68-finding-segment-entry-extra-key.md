---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/cut.ts
supersedes: none
---

**What.** An unknown key added to an event entry's `data` in a segment file is not noticed when the file is checked.

**Why.** A tampering case of the new tests added one and the file still verified. The entry's hash covers only the commitments the event has, so the added key changes nothing that is hashed. The live log's own check does compare the keys.

**Result.** It was so before card GV68, for every segment file. No content, actor, time or decision can be changed this way; the key is ignored by every reader.

**Consequence.** Left as it is and reported: a strict key check on files is a small change for another card.
