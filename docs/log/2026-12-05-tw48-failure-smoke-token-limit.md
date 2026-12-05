---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/model/test/local.test.ts
  - packages/model/src/local.ts
  - "make test-one T=packages/model/test/local.test.ts"
supersedes: none
---

**What.** The first run of the opt-in smoke test on the real GGUF failed: the reply to a JSON schema was cut at 48 tokens and did not parse.

**Why.** The acceptance test, written before the model was on disk, gave the verdict schema an unbounded `reason` and a 48-token limit.

**Result.** The grammar held (the reply was the schema's JSON up to the cut); the limit was too small. The test now bounds `reason` at 80 characters and asks for 160 tokens, and passes on the CPU in 45 s. The provider's error for a schema reply that does not parse now says when the reply reached its token limit.

**Consequence.** The acceptance test was amended after its first commit, on the card's own branch, before the implementation commit.
