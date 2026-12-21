---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/cli/src/tools/workspace.ts
supersedes: none
---

**What.** Under the option a request for an erasure's signed receipt (POST /erase with `receipt`, `memory_erase` with a receipt) is refused (400, the tool's refusal with a next line), and the operator takes it on the machine (`engram erase --receipt`).

**Why.** A receipt is signed evidence about the whole log by design: the chain head's size, hash and seq, the offboarding's seqs and a root over what was redacted, so every event anyone appends moves it. Stripping fields from a signed statement leaves a receipt nobody can verify; answering it whole tells the asker how much others appended. Under the lead's words of 2026-12-13, "close all the open questions using your best judgement", refusing was chosen over a stripped receipt.

**Result.** Declared `refused` with request kind `whole-log`; the keyed setup exercises it.

**Consequence.** A served surface under the option never issues a receipt.
