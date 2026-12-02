---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Settled, for E9.14-6: verify-receipt trusts the set of --key keys for the receipt and the log's checkpoints alike; erase checks the chain with each checkpoint under the key it names.

**Why.** A rotation left a log whose old checkpoints refused the new key.

**Result.** No change to `log/verify.ts`: the signature check given to it accepts only trusted keys, with no single pin. A checkpoint by an untrusted key still fails at the chain.

**Consequence.** Nothing.
