---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW4
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/attestations.ts
  - packages/view/src/view.ts
  - packages/server/test/attestation-view-review.test.ts
  - test/e2e/whose-act.e2e.test.ts
  - "make test-one T=packages/server/test/attestation-view.test.ts"
supersedes: none
---

**What.** Card TW4's review fix pass: a delegated governance act states `user` only when allowed, no `engram/adopt/*` event states a source, a model-sourced or delegate-key viewer sees no credential identifier, and an unverified act reads `agent, unverified` or `you, unverified` by its write's source, each chip carrying its badge's word.

**Why.** The review found a refused grant shown as the person's, a stale write's withdrawal shown as `user`, an agent shown the person's key id, and a person's and an agent's stdio acts alike.

**Result.** Tests first (core, server, MCP). The acceptance test changed twice: its delegated grant lacked a class and was refused, which the old code mislabelled `user`; it now carries one and is allowed; an agent's model key no longer sees its own key id.

**Consequence.** ADR XXXX decisions 3, 6 and 7 restated.
