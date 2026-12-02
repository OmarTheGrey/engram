---
date: 2026-12-02
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** The first run of the shred receipt test answered invalid: `targets` failed, "the store files is not sealed by Engram, which the receipt states otherwise".

**Why.** Erase wrote through the opener's sealing wrapper; verify-receipt opened the store raw.

**Result.** Verify-receipt wraps the store as the opener does; the test passes.

**Consequence.** Nothing.
