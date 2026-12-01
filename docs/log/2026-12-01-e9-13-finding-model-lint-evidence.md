---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/lint/model.ts
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** Review note E9.13-7, left open: a model lint of a team scope may quote a person-scope source's content in its evidence, which is not sealed, since only evidence about a person scope is.

**Why.** Sealing by the scope of every item a finding names needs the finding's sources at append time, which the lint event does not carry.

**Result.** Not measured: whether model replies quote person-scope sources is untested; the deterministic lints' evidence names ids and hashes.

**Consequence.** A later card seals by the scopes a finding's evidence draws on, or states the gap per lint.
