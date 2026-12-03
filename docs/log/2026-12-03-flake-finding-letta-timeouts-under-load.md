---
date: 2026-12-03
author: claude-agent
type: finding
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/test/conformance/conformance.test.ts
  - packages/adapters/test/letta/sealed.test.ts
  - packages/adapters/test/letta/commits.test.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/adapters"
supersedes: none
---

**What.** The adapters project, run three times as load beside the core project, failed 2, 2 and 3 of 899 tests, every one a Letta test.

**Why.** Reported for the next card; this card does not touch the adapters.

**Result.** Seven failures, six at the 30 s timeout: Letta conformance "concurrent writes of different ids each keep their own item" and "every scope lists exactly its own items" (plain and sealed), sealed Letta "lexical search recall", `commits.test.ts` "n writes and m deletes make n plus m commits" and `repository.test.ts` "with a detached HEAD"; and one `EPERM` on a temporary Letta folder in `rv3.test.ts` ("a hard-linked item file"). Each Letta write is a git commit, slow by design. Not rerun alone here.

**Consequence.** A backlog row, "Letta adapter tests time out under load", for a card that measures them as this card measured the rebuild property.
