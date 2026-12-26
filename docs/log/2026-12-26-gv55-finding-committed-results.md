---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV55
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - packages/bench/src/rls/run.ts
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** No committed result was touched by the shifted answers.

**Why.** An error always came before the first wrong answer, so only code that caught it and went on could keep one. Three results were made on Postgres.

**Result.** From the code: on card GV46's path nothing does (the guard throws it on, the write records a failure and throws), nor on the residue check's under redaction. Under shred, sealed.ts's openers catch every error and answer "unopenable", so there a slip could have been swallowed. All three rerun on the fixed transport give the committed bytes. The guard's batch, which no result uses, also caught it: a record that threw sent the batch to be decided again on the same handle.

**Consequence.** Property tests on Postgres, cited by claims, pass again on the fixed transport. With the handle closed, swallowing the error no longer lets a later statement answer.
