---
date: 2026-12-02
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/operator-key.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Review finding OKP-3, decided under the lead's delegation: `engram operator-key rotate` takes `--to <file>`, an existing key file, as the target instead of `--out <file>` (one of the two, never both), and always prints that every log under the old key must be rotated to the same new key before the old one is destroyed.

**Why.** `ENGRAM_OPERATOR_KEY` names one key for every log the surfaces on a machine open, so two logs may share a key; a rotation per log to a fresh key each, or destroying the old key after rotating one log, loses sealed content.

**Result.** A CLI test rotates two logs under one key to one new key (`--out`, then `--to`); both open with the one variable; `--to` the current or a retired key is refused; a `--to` file is never removed. ADR 0051's amendment item 4 and the help say it.

**Consequence.** Nothing.
