---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW61
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - docs/decisions/0004-provenance-and-source-trust.md
  - packages/core/test/unit/plane/noop-write-kind.test.ts
supersedes: none
---

**What.** A version's kind is the least trusted of what the write path sets and every kind an allowed version of the id recorded the same content at (merging form). The gate judges at that kind. A person retyping identical text under the id stays at it; the reason's `next` step says to write a new memory.

**Why.** ADR 0063 decision 5: only the person's confirmation makes a guess hers. Rejected: refusing a delegated acceptance of an item whose history held model content, which blocks a lawful act and still records her re-save as hers. Rejected too: keeping the content's own kind over a less trusted writer, which would undo card E2.15's decision that an agent's reopen is `model` and relax invariant 8.

**Result.** ADR 0004 amended.

**Consequence.** An agent's rewrite without new words holds a person's text at `model` on that id; she writes it anew.
