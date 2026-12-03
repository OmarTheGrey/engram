---
date: 2026-12-03
author: claude-agent
type: decision
card: E1.6c
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/test/unit/log/attacks.test.ts
supersedes: none
---

**What.** A held checkpoint makes OK only when it is signed and its signature verifies under the pinned key; an unsigned held checkpoint at the head, or one signed with no key pinned, leaves the verdict UNSIGNED.

**Why.** The file comes from outside the database but the verifier cannot tell who wrote it. The pinned signature is what ties it to the operator; without it a rewriter could hand over a checkpoint of their own rewritten chain. An unsigned held checkpoint still detects a cut or a rewrite behind it (the `held` check fails), so it keeps its use.

**Result.** Tested in `attacks.test.ts`: unsigned held, held behind the head, no key pinned, each UNSIGNED; signed at the head, OK.

**Consequence.** If wrong, the cost is an extra `--key` at checkpoint time, which the rule of 2026-11-21 already required for OK.
