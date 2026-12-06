---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/consent.ts
  - packages/core/test/unit/plane/consent-review.test.ts
  - packages/ui/src/Consent.tsx
supersedes: none
---

**What.** The review's F8: Incognito's window came from the client's clock, a window that had already ended was accepted, and the inspector showed nothing for an opt-out of every write.

**Why.** A client's clock can be wrong or chosen; an ended window covers nothing and misleads the list.

**Result.** Every surface sends a length (`for_seconds`, `for_minutes`, `--for`); the plane makes `[at, at + length)` from its own clock and refuses a length with since or until, one under a minute or over ten years, and a window already ended, before the log is touched. The words of an opt-out with neither topic nor source start "every write" on every surface, and the inspector's form has an Every write box. The property test learned to expect the refusal.

**Consequence.** Closed.
