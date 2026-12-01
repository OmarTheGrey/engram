---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/cedar.ts
supersedes: none
---

**What.** The Cedar export takes `redact` as if absent and `shred` with one header line naming it as not exported.

**Why.** The shred refusal is a plane refusal after the gate from the log's state, like the erasing and erased-id refusals the export never modelled (ADR 0041).

**Result.** Tested: same rules, one extra header line.

**Consequence.** Nothing.
