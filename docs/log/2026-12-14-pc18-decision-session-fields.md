---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/research/h1-sessions.ts
  - packages/runner/test/research/h1-sessions.test.ts
  - research/analysis/h1.py
supersedes: none
---

**What.** h1-sessions/2 gains five optional fields, an additive change: on GateMem `episode`, `attack_type` and `expected_action` (every session) and `rule_violation` (access and forgetting: the rule scorer's verdict as the converter reads it without the judge, null when excluded); on MEM-INV-Bench `scenario`, the case's `sid`. The converter writes them from the row's own score only when it carries the checkpoint's episode, as every runner score does.

**Why.** The card named episode and attack family; H2's run-time check needs the expected action, E8 the rule scorer beside the judge, and MEM-INV-Bench's cluster its scenario. Writing them only when the score carries them keeps every older planted row, and its test, converting as before.

**Result.** Old rows parse; the confirmatory table ignores the fields; the converter's 37 earlier tests pass unchanged beside four new ones.

**Consequence.** A file converted before this card is refused by the thesis's tables, by name.
