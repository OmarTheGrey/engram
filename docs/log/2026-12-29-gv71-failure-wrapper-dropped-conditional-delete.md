---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV71
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/core/src/plane/adopt.ts
  - docs/decisions/0059-conditional-delete.md
supersedes: none
---

**What.** Since card CDEL, every surface that opened a files or Letta store under shredding purged erased records without the store's conditional delete.

**Why.** The opener's wrapper lists the methods it forwards, and nobody added `deleteIf` to the list. An optional method that is missing is no type error: the plane takes the store to have none and falls back without a word. The scan of card CDEL looked at test doubles that change `delete`, not at product wrappers.

**Result.** Reproduced before the fix: an edit made as the store's delete began was removed with the file, and the adoption reported nothing deferred.

**Consequence.** Fixed. The window was two store calls long, for a record under an erased id only. An edit lost that way before the fix left no trace, so none can be counted.
