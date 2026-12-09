---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/unit/oracle.test.ts
supersedes: none
---

**What.** The oracle gains `agentActPlan` and `agentActProblem`, its own reading of an accountable agent act: the reason's last words naming the person and a quoted plan, and a delegated attestation. Written apart from `policy/person-acts.ts`, as the oracle's header asks.

**Why.** The invariants file is lead-owned and needs a decision entry for a change; the delegation property judges with the oracle, not with the plane's own parser.

**Result.** Unit tests in `oracle.test.ts`.

**Consequence.** A second reviewer should read this oracle change.
