---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/leakage-agent-profile.test.ts
  - research/configs/leakage.json
supersedes: none
---

**What.** The agent profile's leak suite is its own file, outside the leakage row's suite; the c7 suite and the CLI parity suite are unchanged.

**Why.** Adding probes to `packages/mcp/test/leakage.test.ts` or `packages/cli/test/parity.test.ts` would move research/results/h1-leakage.json, and this round moves no row.

**Result.** The file probes all 33 tools as every probe actor (no leak), the positive control, denied against missing ids for eleven id-taking tools, and that a model's operations log the same events in both profiles.

**Consequence.** Backlog row "The agent profile's leak suite in the leakage row".
