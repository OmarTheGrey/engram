---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV62
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/label.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/adopt.ts
  - packages/core/src/oracle.ts
  - packages/cli/src/commands.ts
  - packages/core/test/unit/plane/label-kept.test.ts
supersedes: none
---

**What.** A version keeps what it does not state of a label; a close keeps whose words they are; a hidden item named in a lineage tells nothing of its words. `engram write --file` takes a labelled item, and stores an unlabelled one at version 1 as before.

**Why.** The three failures this card logs, all in merged code.

**Result.** Each was seen to fail first. Pilot-run code edited: `plane/write.ts`, `plane/adopt.ts`, `oracle.ts`. Registered bytes: a version of an item with no label is returned as it came, and no registered run names a lineage; the replays are reported with the card's gates.

**Consequence.** The review judged the card by commit. The rule of who may change a label was split off as card GV64, whose last review found two defects, so it waits for card GV11 and these three merge without it.
