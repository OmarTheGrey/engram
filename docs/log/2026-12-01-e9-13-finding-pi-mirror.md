---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/events.ts
supersedes: none
---

**What.** Events returned to callers are plaintext, so the pi extension's custom entries mirror plaintext under shred.

**Why.** ADR 0051's decision 5 hoped those mirrors would hold sealed events.

**Result.** The amendment states it; the pi session files are already in the ADR's list of what is not protected.

**Consequence.** A later card may mirror the stored form.
