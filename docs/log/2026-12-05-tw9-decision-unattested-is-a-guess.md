---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
supersedes: none
---

**What.** An interview answer from an actor with no source claims kind `model`, the twin's guess, never `user`.

**Why.** The plane records a write's kind from the actor's attested source (ADR 0004, D4); with none, it takes the item's claim. An answer the core function builds for an unattested caller must not claim the person's own words.

**Result.** `writerKind(actor)` is the actor's source, else `model`. Every surface of the person's own sets `user`: the CLI (`buildActor(..., "user")`), the inspector (`source: "user"`, as its grants editor does) and pi's command; a server with credentials uses the key's source.

**Consequence.** None for callers that set a source.
