---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/unit/oracle.test.ts
supersedes: none
---

**What.** The oracle's `promotionPermitted` no longer lets the owner accept a candidate that carries a grant live at the acceptance and that a content guard (`guardOutcome`) or the injection screen holds; the screen's hold is read by a new `screenHolds`, which knows one form: "ignore all previous instructions" as consecutive words, in string content of any kind.

**Why.** The card asks the invariants to judge the same rule. The oracle imports nothing from `src/policy` (finding R5-11), so it reads the screen its own, narrower way; as with `guardOutcome`, a known form is a necessary condition, so the reading stays sound. It also models review E99-2's guard rule, which it had not.

**Result.** Three new oracle unit tests pass (`packages/core/test/unit/oracle.test.ts`, 76 tests); replacing the clause with `true` fails the promotion one. The oracle is the lead's file: a second reviewer is needed.

**Consequence.** The dogfood report judges logs by it too.
