---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - fixtures/workspaces/procedures/workload.json
  - packages/runner/src/procedures-workspace.ts
  - packages/runner/test/procedures-workspace.test.ts
  - make test-one T=packages/runner/test/procedures-workspace.test.ts
supersedes: none
---

**What.** `fixtures/workspaces/procedures/`: card D2's five candidates written by their owner, the four D3 left candidates presented with their replays, every replay file and the session index, written from D3's run by `packages/runner/scripts/procedures-workspace.ts` (`make fixtures` runs it); its policy is medium with the safety scan reporting and drift on.

**Why.** The acceptance needs seeded candidates from D2 and D3, not invented ones.

**Result.** The runner test replays D3 with zero new calls and finds every file byte for byte (3 tests); D3's own cassettes and fixtures are unchanged. The runner's candidate result now carries the replay it presented, an additive field of `.engram` output only.

**Consequence.** A change to D2 or D3 is caught by this test.
