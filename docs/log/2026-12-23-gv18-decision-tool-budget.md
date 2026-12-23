---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/mcp/test/skill-calls.ts
supersedes: none
---

**What.** The two new tools put the CLI tools' descriptions at 4,938 characters against ADR 0060's budget of 4,500. Rather than raise the budget, the new descriptions are short and five existing ones (log checkpoint, signing key, hook install, discover, audit ropa) were tightened without losing what they say: 4,497. The skill harness classes a CLI tool's answer that names a verdict as `ok`, and the signing key tool's answer names one (`created`).

**Why.** The budget is a recorded decision; the descriptions carried filler. A CLI tool that writes but decides nothing otherwise classed as `no decision`, which no skill example may expect. Under the lead's delegation of 2026-12-03.

**Result.** `mcp-cli-tools.test.ts` passes, the skill's new loop included.

**Consequence.** The next CLI tool needs its own room under the budget.
