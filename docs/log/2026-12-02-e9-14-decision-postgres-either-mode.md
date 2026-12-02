---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Settled, for E9.14-11: with the redaction bytes rule, a Postgres log's receipt is unchecked under either mode, and ADR 0051's amendment says so instead of under shred.

**Why.** The review asked for under shred; the redaction rule made it both.

**Result.** The amendment's item 3 is revised and dated 2026-12-02.

**Consequence.** Nothing.
