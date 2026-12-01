---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - "ENGRAM_INVARIANTS=1 pnpm exec vitest run test/property/invariants.test.ts -t \"content guards on\""
supersedes: none
---

**What.** The first run of the guard test of invariant 2 failed in its own setup: "the earlier version lands: expected 'deny' to be 'allow'", seed 641184170.

**Why.** The rewrite case gave the earlier version of a procedural item plain text as its content, which the schema refuses (procedural content is a body and tools).

**Result.** The earlier version keeps the item's content shape. The second run passed the property but missed one guard: 18 cases over `max_content_bytes`, under the floor of 20; the limit's range was lowered from 8 to 96 bytes to 4 to 48, and the test passed.

**Consequence.** None beyond the test.
