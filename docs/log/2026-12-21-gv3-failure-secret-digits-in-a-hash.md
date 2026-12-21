---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** `tools.test.ts`, "no answer of the suite carried a key, a private key or memory content", failed once in this pass: the answer of `memory_export_subject` contained "4417", the secret's digits, inside the sha256 of the encrypted export (`...ecb9075041441796dc...`), not the secret itself. The rerun passed.

**Why.** The export is encrypted with age, whose output is random, so its sha256 is random and holds any four digits with a chance of roughly one in a thousand per run. The test looks for the digits anywhere in the answer.

**Result.** Not this card's: the test and the export are untouched. A flaky test, logged once.

**Consequence.** The test could look for the secret's words rather than its digits, or leave the export's hash out of what it searches; backlogged.