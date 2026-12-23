---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - packages/core/src/log/projection-verify.ts
supersedes: none
---

**What.** Two limits stay after the review's fixes. First, a handle that never resolves again after another handle or process appends a reach-changing event keeps its older snapshots, which can hold a granted item's content erased there, until it resolves or is closed; under `erasure.mode` shred a receipt written elsewhere can report the key shredded while that heap holds the plaintext. Second, `rebuild()` elsewhere, repairing a projection edited by hand (a widened scope column), moves no epoch, so a long-lived handle serves reach from the edited rows until a reach-changing event; before the card the repair took effect at once.

**Why.** Nothing crosses handles but the log; a rebuild is not an event.

**Result.** Both stated in principal.ts and docs/architecture.md; the second needs database write access, which `engram log verify --projection` detects.

**Consequence.** A per-log rebuild counter in the epoch row would close the second; left open.
