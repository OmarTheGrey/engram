---
date: 2026-12-02
author: claude-agent
type: finding
card: E9.14
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - docs/log/2026-12-01-e9-13-finding-surfaces.md
supersedes: docs/log/2026-12-01-e9-14-finding-shred-cli.md
---

**What.** Through the CLI a receipt is redaction-only, and verify-receipt cannot open a digest key held wrapped: once a provider exists, erase uses it through the opener, and verify-receipt needs it passed too.

**Why.** Review finding E9.14-10 corrects the 2026-12-01 entry's no change here.

**Result.** Core's verifier takes `keyProvider`; the CLI passes none until card OKP wires ENGRAM_OPERATOR_KEY.

**Consequence.** A backlog row.
