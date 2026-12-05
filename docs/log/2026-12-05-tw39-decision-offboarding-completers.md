---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - docs/tasks/TW28.md
  - docs/log/2026-11-28-e2-14-decision-approval-shape.md
supersedes: none
---

**What.** `offboarding.completers` takes person principals only (`person:<id>`, the new `PersonPrincipal`), at least one, where the card wrote `Principal[]`; `redirect_days` is an integer from 1 to 90 with no schema default.

**Why.** TW28 says the completing actor is user-sourced and verified and refuses a delegated actor, so an agent (`agent:pi`), a role or a bare string could never complete an offboarding; card E2.14's review found the same with free-string approvers and typed them. Narrowing costs nothing while every value is refused. A default of 30 in the schema would write a value on parse and change the parsed bytes, so TW28's evaluator applies it.

**Result.** `agent:pi`, `role:hr` and `hr-lead` are schema errors at `offboarding.completers.0`; 0, 91 and 1.5 at `offboarding.redirect_days`.

**Consequence.** If TW28 needs a role as completer, that is a schema pull request.
