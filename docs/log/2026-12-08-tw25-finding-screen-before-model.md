---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/src/extract.ts
  - packages/runner/test/extract.test.ts
  - packages/core/src/ingest.ts
supersedes: none
---

**What.** The extraction job built its prompt from the config's records without card TW21's screen, so a secret or personal data in a record would reach the model.

**Why.** The stage screens rows it writes, but an extraction config may name records directly.

**Result.** `screenRecords` now runs core's `screenStaged` over every record first. Following card TW21, a matched record is skipped whole, never redacted, and the row names its locator and the matched kinds, never its text. The new test plants an AWS key: it is absent from the prompt and from the row, and span indices count only kept records. A batch the screen empties makes no call. The fixture's ten records all pass.

**Consequence.** No live extraction can send screened text to a model.
