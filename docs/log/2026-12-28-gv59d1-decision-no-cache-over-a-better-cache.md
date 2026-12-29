---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
  - packages/core/src/plane/principal.ts
supersedes: none
---

**What.** The guard's reach is asked about its hits, and not kept in a cache that is invalidated more finely.

**Why.** A cache must prove for every kind of event whom it touches, and a miss would still read the whole reach.

**Result.** Weighed: carrying the snapshot forward by the events since, whose time tells how much others wrote; dropping only the askers an event can touch, where a write still drops a whole team; keeping only granted items, which saves 5 microseconds each. With nothing kept, a revoked grant, a passed expiry, a set or lifted withhold, a move, an erasure and a policy change made by another process are in the next guard's answer, tested on both backends.

**Consequence.** One timing channel closes: whether anything was written since the asker's last question. One stated for reads by id now holds here: whether a person in reach withholds anything.
