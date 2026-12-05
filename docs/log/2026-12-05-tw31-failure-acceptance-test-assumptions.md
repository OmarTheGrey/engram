---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW31
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/subject-export.test.ts
  - packages/core/test/unit/portable.test.ts
supersedes: none
---

**What.** Two of the first tests rested on wrong assumptions about the plane.

**Why.** The CLI acceptance test expected four adopted rows after `engram write` over the synthetic memory folder, but a write does not sweep a store folder; only a read adopts it. A core test had the owner promote his own adopted item into the team scope, which a widening refuses without a reviewer, and the owner never approves (ADR 0026).

**Result.** The CLI test now reads first, as the person does, and asserts the four adoptions; the core test has a reviewer promote and checks the person's own promotion by rewriting the event's actor in a copy of the log.

**Consequence.** None for the code.
