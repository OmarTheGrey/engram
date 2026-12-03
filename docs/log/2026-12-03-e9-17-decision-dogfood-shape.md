---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.17
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/dogfood.md
  - docs/decisions/0026-promotion-corroboration-and-review.md
  - docs/decisions/0027-http-contract-client-and-inspector.md
supersedes: none
---

**What.** Each member runs a second `engram serve` under the Knowledge profile on port 7314, over its own empty store folder and its own log under `~/.engram/knowledge/`, declaring `--member person:<id> --member team:engram --member org`, writing through the CLI only; Claude Code stays on the twin's server, and the twin's hook entry gains `--root` and `--protect` for the new store and log.

**Why.** Rule 12 keeps each log on its machine; identity is self-asserted (ADR 0027); review needs a second member (ADR 0026). One log per profile, since the report judges a whole log under one policy. The team is named `team:engram`; org is included so provenance for org is exercised by cited documents.

**Result.** Team and org writes stay candidates for the two weeks; the report judges that none was read or became active without a reviewer.

**Consequence.** If wrong, cross-member approvals go unexercised (limit 1).
