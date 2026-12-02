---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/src/registry.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Review finding OKP-5: the create command's output on Windows, its help, doctor's operator key check on Windows and ADR 0051's amendment item 2 say that on Windows the key file takes its folder's access list, which Engram does not check.

**Why.** Only a decision entry said so; an operator could keep the key in a shared folder unwarned.

**Result.** A CLI test calls `checkOperatorKey` as on win32 and on linux and finds the sentence only on the first. An access list check is not built.

**Consequence.** A later card may inspect the access list.
