---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/seal.ts
  - packages/core/src/crypto/sealed.ts
  - docs/absorbed.md
supersedes: none
---

**What.** The copied cipher is `seal.ts` alone; the plane's sealing is our own `sealed.ts` beside it.

**Why.** The card names `seal.ts` for the copy; keeping the copied file apart keeps its register row and NOTICE exact.

**Result.** One absorbed row (copy, MIT, `01adfceedee8`), one NOTICE paragraph; scrypt not taken.

**Consequence.** Nothing.
