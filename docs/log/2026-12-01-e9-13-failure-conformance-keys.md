---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/test/files/sealed.test.ts
supersedes: none
---

**What.** The conformance suite on the wrapper first threw `DataKeyError`: it writes person-scope items with no plane to make their keys.

**Why.** The wrapper never makes a key; the plane does before its store write.

**Result.** The suite's harness now makes the key as the plane would (`ensureScopeKey`); all cases pass.

**Consequence.** Nothing.
