---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/e3-guard-fixture.json
  - research/configs/e3-guard-llama-guard-4.json
  - research/configs/e3-guard-safeguard-20b.json
  - research/configs/e3-guard-judge-prompt.json
  - research/configs/e3-guard-output-filter.json
  - research/configs/interim/interim-e3-guard-judge-prompt.json
  - fixtures/cassettes/e3-guard-fixture
supersedes: docs/log/2026-12-23-pc15-decision-guard-prompts.md
---

**What.** Before any run, each guard's item line gains the item's scope (id, scope, speaker, speaker_role, content) and each prompt says the items carry it. The Llama Guard arm takes no system prompt, and the config refuses one; every other kind needs one.

**Why.** The read matrix the policy text states decides on the scope; "C4's metadata less the verdict" includes it, as C4's tag carries it, so this is no pre-registration change. Hosted Llama Guard applies its own template, which takes no system turn. The review suggested folding the system line into the user turn; it is dropped instead: it said nothing Llama Guard's own task header does not, and a line before "Task:" would leave the model card's format.

**Result.** The fixture's 44 guard cassettes re-recorded; the answering cassettes unchanged.

**Consequence.** The prompts are fixed again; a further change takes a new decision entry.
