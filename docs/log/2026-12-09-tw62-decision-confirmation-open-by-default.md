---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/confirm.ts
  - packages/core/src/policy/cedar.ts
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/load-options.test.ts
supersedes: none
---

**What.** `confirmation.delegated`: absent and `on` are open, `off` closes it. The Cedar export now refuses a policy naming the option either way (it translates neither) and exports one naming none as before; the policy diff counts a candidate open above a ceiling with `off` as a widening. `DELEGATED_WORDS` changed; `confirmationIn` still reads card TW8's words.

**Why.** The card asks open by default with a way to close; no registered preset and not `twin.yaml` names the option.

**Result.** Preset bytes and their Cedar export unchanged.

**Consequence.** This is the only Twin option whose absence opens a behaviour, noted in consistency row O8.
