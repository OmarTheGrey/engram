---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/live.test.ts
supersedes: none
---

**What.** `live.test.ts` failed twice: it read `pilot-h4-f1.json` and `pilot-h4-f2.json`, which card PC11 removed with the free slots.

**Why.** The test checks that a model id's colon becomes an underscore only in its cassette folder's name, and used the free pilot configs as its examples.

**Result.** It now pins an H4 member's config (`pilot-h4-gemma-4-31b.json`) to the same two `:free` ids in the test itself; the file passes alone.

**Consequence.** No pilot config needs to name a free model for the behaviour to stay tested.
