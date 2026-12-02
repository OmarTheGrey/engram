---
date: 2026-12-02
author: claude-agent
type: finding
card: RDV
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/cli/src/registry.ts
  - AGENTS.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Finding RDV-2 (review B3): a log cut back to a signed checkpoint still stored in it verifies OK, though AGENTS.md, the CLI's verify note and the ledger say UNSIGNED, never OK.

**Why.** The review found it in the README; reproduced on a scratch log, offline.

**Result.** Reproduced: write; `log checkpoint --key priv.pem`; write; `log verify --key pub.pem` gives UNSIGNED (exit 3). Deleting the later event's rows and resetting chain_head to the checkpoint gives OK (exit 0). With a later checkpoint also written by `--out outside.cp`, cutting back to the first and dropping the second gives OK without `--checkpoint`, and FAILED (exit 1) with it: "the held checkpoint 1 covers 3 entries, but the chain holds 2: its tail was cut".

**Consequence.** The README and the ledger's limit state it now; backlog row "Card E1.6c" corrects AGENTS.md, CLAUDE.md, the CLI note and the verdict rule.
