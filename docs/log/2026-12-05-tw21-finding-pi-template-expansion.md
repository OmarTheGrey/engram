---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/pi.ts
supersedes: none
---

**What.** Card TW21 found that a pi `user` message may hold an expanded prompt template.

**Why.** The card asks for a finding for each format detail the readers could not confirm.

**Result.** pi expands a template before the text enters the session (its docs/prompt-templates.md), and the format does not mark it, so such text is staged as typed. Whether skills expand the same way is unverified.

**Consequence.** A vendor change fails closed, naming what it saw; the reader is then updated by a card.
