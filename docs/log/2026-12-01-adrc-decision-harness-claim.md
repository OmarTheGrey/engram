---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/decisions/0035-store-independence-is-a-design-property.md
  - docs/decisions/0001-pi-as-base.md
  - docs/decisions/0022-other-harnesses-through-mcp.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0035 gains an amendment (AM14) naming ADR 0001 decision 8 and its consequence: the harness claim is stated as untested, and C7 is run by no hypothesis.

**Why.** Pair S3: ADR 0001 says harness-agnostic is demonstrated by the MCP path and measured as its own condition; ADRs 0035 and 0022 (item 25) say otherwise without naming it.

**Result.** Settled by items 20, 24 and 25, decided under the lead's delegation on 2026-11-20.

**Consequence.** Nothing beyond those items is decided; the lead may overturn them.
