---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/erasure-gaps.test.ts
  - packages/core/test/unit/plane/cross-handle-verify.test.ts
  - packages/core/test/model/replay.ts
  - packages/core/test/helpers/failpoint.ts
  - packages/bench/src/residue/check.ts
supersedes: none
---

**What.** Every test double and fault wrapper that overrides `delete` now overrides `deleteIf` alike; card ERASE-RES's test block runs on a store with the method and on one without.

**Why.** A wrapper that inherits the inner store's `deleteIf` bypasses its own fault (14 core tests failed for it). Running ERASE-RES's block on both stores keeps the re-read path covered.

**Result.** The replay harness and failpoints fire the delete's points; V6 and V7 take the delete path explicitly (`deleteIf: undefined`); the residue check's moved and refusing views pass it through. No assertion of an earlier card changed; the registry entry "fake without search or history" became "fake without search, history or a conditional delete", and the one test naming it follows.

**Consequence.** ADR 0059, decision 7, states the rule for any new wrapper.
