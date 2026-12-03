---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/grant-after-acceptance.test.ts
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
supersedes: none
---

**What.** The first run of the reproduction had one case fail for the wrong reason: a `Plane.write` adding a grant, made by Dana with source `tool`, was refused under `engram/grant/source`, not held by the screen.

**Why.** ADR 0034 decision 6: a rewrite that changes the grants is the owner's, user- or import-sourced only. The test, not the plane, was wrong.

**Result.** The case now writes as Dana, user-sourced; the screen's every-kind rule holds the item, and the case passes. The other seven failures were the right ones (the grant change allowed).

**Consequence.** None.
