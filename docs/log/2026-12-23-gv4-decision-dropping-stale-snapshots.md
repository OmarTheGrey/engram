---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV4
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** Three drops, all adopted from the review. An event that moves the epoch, or a rebuild, calls the handle's listener (events.ts `onReachMove`) inside the appending transaction, clearing every snapshot it holds. A resolve reading a trusted epoch the handle has not seen drops snapshots of every other epoch, and an untrusted key drops all (`settle`). An offboarding clears its handle's snapshots when it ends, whatever it decided.

**Why.** The listener drops plaintext at once on the handle that erased it; `settle` reaches events appended by another handle or process, which no listener sees; the offboarding's clear is defence in depth. A purge inside a transaction that rolls back costs one miss, nothing else.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** The residue left is its own finding entry.
