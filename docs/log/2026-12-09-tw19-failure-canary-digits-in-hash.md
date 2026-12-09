---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tools.test.ts
  - docs/log/2026-12-07-tw11-failure-canary-digits-in-hash.md
supersedes: none
---

**What.** On the branch rebased over card TW17 the CLI project failed once in `tools.test.ts`, "no answer of the suite carried a key, a private key or memory content": the answer of `engram_log_checkpoint` held `4417`, the canary's digits, inside the chain head's hash (`7e0f1f54417eb...`).

**Why.** The flake card TW11 logged: a four-digit canary turns up in a hex hash about once in a few hundred runs. This card does not touch the test or the checkpoint.

**Result.** The file passes when run again on the same tree.

**Consequence.** As TW11's entry says, a canary that cannot occur in hex would remove the flake; a row for the backlog's owner.
