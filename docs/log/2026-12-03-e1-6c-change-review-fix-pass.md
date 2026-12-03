---
date: 2026-12-03
author: claude-agent
type: change
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/test/unit/log/attacks.test.ts
  - packages/cli/test/log.test.ts
  - packages/cli/src/registry.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - AGENTS.md
  - research/configs/claims.json
supersedes: none
---

**What.** The review fix pass: the trust assumption behind OK is stated (E1.6c-1), the verifier's notes never advise signing at the head alone (E1.6c-2), A2 and A3 give a checkpoint kept outside (E1.6c-3), and the help, exit-3 line and TUI status are corrected (E1.6c-4 to E1.6c-6).

**Why.** A stored checkpoint copied out of the database is indistinguishable from one kept outside, and the note's remedy signed a cut log.

**Result.** New tests in `attacks.test.ts`: the copied checkpoint makes OK, named as the stated assumption; on a cut log, `writeCheckpoint` given the later checkpoint kept outside throws "its tail was cut" and writes nothing. The CLI test asserts the same through `log checkpoint --checkpoint` (exit 1). The review's surviving mutant (`latestHeld > 0`) now fails A2 and A3 on both backends.

**Consequence.** AGENTS.md, CLAUDE.md, the READMEs, the help, ADR 0038's amendment and the ledger say the same.
