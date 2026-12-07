---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** On the fix pass's tree the CLI project failed once in `tools.test.ts`, "no answer of the suite carried a key, a private key or memory content": the answer of `engram_log_checkpoint` contained `4417`, the digits of the suite's canary sentence.

**Why.** The match was inside the checkpoint's log hash (`...afc44177b...`), a SHA-256 over a log whose event ids carry the clock. A four-digit canary turns up in a hex hash about once in a few hundred runs. The test is main's, and the fix pass does not touch it.

**Result.** The CLI project was rerun on the same tree; see the change entry's gate list.

**Consequence.** For a later card: a canary that cannot occur in hex, such as a word, would remove the flake.
