---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/live.ts
  - packages/runner/src/guard-models.ts
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** Two choices. The Llama Guard template check keeps `custom_category_applied` as an optional field that must agree with its calls, rather than dropping it; each direction's expected verdict is fixed in code (unsafe where the custom category forbids, safe where it allows), and `prompt_sha256` is canonical JSON of the arm's `prompt`. The output filter's `RepliesIndex` refuses a second C2 row of one item, store and seed rather than adding the model to its key.

**Why.** A file stating the flag keeps saying what its author meant, and a contradiction is caught. A results row carries no model, so keying by model is impossible; one run's rows per file is the contract.

**Result.** Tests cover a contradicting flag either way, half applied, a doubled or missing direction, a wrong expected verdict, a reworded prompt and a doubled row.

**Consequence.** PC19's pinning step writes the check in this shape.
