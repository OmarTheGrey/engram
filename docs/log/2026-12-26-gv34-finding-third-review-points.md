---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/server/test/noninterference-kit.ts
  - docs/tasks/GV33.md
supersedes: none
---

**What.** The third review found no blocking point. Closed here: the contract says a repeated id counts toward the 1,000 entries a request may hold, though core and the CLI count distinct ids; the roadmap's status. Kept as a stated limit: a guard's rows grow by one for each item shared with a member.

**Why.** A list of 1,001 entries repeating an id is refused over HTTP and MCP and taken by the CLI; both fail closed.

**Result.** The reviewer compared 16,000 random guards with the intersection of each recipient's own, with no difference.

**Consequence.** Found while stacking on card GV32b: a changed `--audience-keys` file leaves no membership event, since the watch reads the files that authenticate. Card GV33 decides it. The noninterference kit's governed setup now answers audiences too.
