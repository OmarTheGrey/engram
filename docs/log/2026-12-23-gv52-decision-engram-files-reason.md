---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/bypass.ts
  - packages/mcp/src/hook.ts
  - packages/pi-extension/src/extension.ts
supersedes: none
---

**What.** The name the hooks and the pi extension give Engram's own guarded files, `engram`, is now core's `ENGRAM_FILES`, and a path bypass under it is recorded as "the path is one of Engram's own files (its log, keys, outputs, cuts or a harness's settings)". Every store root keeps its words.

**Why.** Card GV18's sixth review, point 5. Fixing the words in the hook alone would leave the event's reason, which the timeline and the decision export show, saying a store. The branch is on Engram's own name, not a store's, so AGENTS.md's rule against store-specific branches in core is kept. The three pi-extension attack tests that matched the old words now match the new; no fixture, cassette or results file held them.

**Result.** One clause, one template in the export's list.

**Consequence.** A new guarded place needs no new words.
