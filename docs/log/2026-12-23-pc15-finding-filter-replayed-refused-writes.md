---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/guard-models.ts
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** The review of 2026-12-23 found that `c2Reads` rebuilt C2's reads by replaying every recorded `memory_write` whose scope was a string. A row records every tool call the model asked for, including ones pi's agent loop refuses before execution (`validateToolArguments`: a class other than semantic or episodic, a confidence outside 0 to 1, no content). The probe wrote a refused item and shifted the next id, so the filter could be shown items, ids and content C2 never read, and nothing compared the rebuild with what C2 saw; a write with no content also crashed the retrieval.

**Why.** The fixture's C2 sessions only read: no `memory_write` was ever replayed, so the write path had no coverage, and the `replies` source the live output-filter config uses had no test.

**Result.** Closed by the fix pass, with planted tests.

**Consequence.** Only the planted tests cover a replayed write.
