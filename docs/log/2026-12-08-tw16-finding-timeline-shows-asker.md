---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/src/plane/ask.ts
supersedes: none
---

**What.** A member of the asked person's scope other than the person sees, on the timeline, that a colleague asked: the ask's event with its actor, rule and reason, never the question's words (the timeline shows an item only where the read filter returns it, and a candidate it never does). Found by card TW16's review.

**Why.** The timeline shows a member every event naming a scope it reads; the queue shows a question to its owner alone, the timeline is not narrowed the same way.

**Result.** Not fixed: in a twin deployment the person is the only member of their scope.

**Consequence.** A later card may narrow `eventVisibleTo` for `engram/ask/open`.
