---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Settled, for E9.14-10: verify-receipt takes no key provider yet, and says so in its help, AGENTS.md and the backlog.

**Why.** Card OKP, which wires ENGRAM_OPERATOR_KEY into the opener, is not merged; core's verifier already takes `keyProvider`.

**Result.** Over a log whose digest key is held wrapped, the subject and the store's identity answer unchecked until the provider is passed.

**Consequence.** OKP's merge adds one option to verify-receipt.
