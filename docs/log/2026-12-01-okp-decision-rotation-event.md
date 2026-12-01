---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/rotate.ts
  - packages/core/src/dogfood.ts
supersedes: none
---

**What.** The rotation's event is op `retire` with no item and no scope, decision allow, rule `engram/keys/rotate-operator`, its reason naming both key ids and the counts, by the principal `--as` names (default `operator`).

**Why.** Rule 5 forbids a new op; the offboarding report is already a `retire` with no item; an event with no scope is shown to its maker only, and it holds no content.

**Result.** The rule is in `ENGRAM_RULES` so the dogfood report knows it.

**Consequence.** Nothing.
