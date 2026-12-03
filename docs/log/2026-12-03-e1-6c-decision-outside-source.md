---
date: 2026-12-03
author: claude-agent
type: decision
card: E1.6c
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/src/receipt.ts
  - packages/core/src/audit/report.ts
supersedes: none
---

**What.** The only outside source that can make OK is a checkpoint the caller supplies (`VerifyOptions.held`, the CLI's `--checkpoint`); a signed audit report or erasure receipt is not read by `log verify`.

**Why.** A checkpoint is the artifact `log checkpoint --out` writes for exactly this, and it covers the chain's head by size, root and hash. A report or a receipt pins a head too, but only up to when it was issued, and each already checks its own head against the log (`audit verify`, `verify-receipt`), so a second path into `log verify` would add parsing and trust rules for no new protection.

**Result.** OK requires a held checkpoint at the head; nothing else counts.

**Consequence.** If wrong, an operator holding only a recent receipt gets UNSIGNED where OK was defensible; they can also keep a checkpoint, which costs one command.
