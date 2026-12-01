---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/load.ts
  - packages/core/src/policy/diff.ts
  - packages/server/test/contract.test.ts
supersedes: docs/log/2026-12-01-e2-20-decision-diff-defaults.md
---

**What.** As before: the diff's baseline is the workspace's policy, and the ceiling defaults to it. Test exits 0 or 1, diff exits 0 within or 1 widens, and 2 is usage. Both routes take JSON. New: POST /policy/test and POST /policy/diff refuse what the loader refuses (400, InvalidCallError): a second rule for a key, a level with no rule, an option nothing builds. They call `policyProblems`, the loader's own semantic check, now exported. The superseded entry claimed the diff route refused unbuilt options; it did not (review E2.20-9).

**Why.** A policy object from a request never met the loader. The evaluator takes a level's first rule, so a second one could hide a widening from a last-wins diff.

**Result.** A contract test sends a wide first team rule and an unbuilt option; both are 400.

**Consequence.** A caller sends only policies that would load.
