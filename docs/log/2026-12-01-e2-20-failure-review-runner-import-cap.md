---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/property/cases-plane.test.ts
supersedes: none
---

**What.** Review E2.20-5: `engram policy test` passed a case the plane decides the other way. Under strict, an import-sourced write claiming tool into a team: the runner said allow, Plane.checkWrite says deny.

**Why.** The runner copied two steps of the plane's write path (withPlaneProvenance, evaluateWrite) and missed the third, the import cap's second judgement at the attested import kind (card E2.15).

**Result.** The pure part of decideWrite is now one exported function, plane/write.ts `judgeWrite`. The plane, the runner and the ceiling property all call it. A unit case reproduces the review's scenario. A property compares the runner with Plane.checkWrite on a fresh plane and fails on the copied path, with the second judgement reached on some draw. The plane's unit and counterexample tests pass unchanged (1,140).

**Consequence.** A future step of the plane's write judgement reaches the runner with no second edit.
