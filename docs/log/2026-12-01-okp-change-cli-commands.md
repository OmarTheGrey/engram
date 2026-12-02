---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/operator-key.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/machine.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/tui/parity-surfaces.test.ts
supersedes: none
---

**What.** Added `engram operator-key create` and `engram operator-key rotate` to the registry with `home: false`, reached from the palette and the doctor screen's two new buttons; AGENTS.md and CLAUDE.md name both and `ENGRAM_OPERATOR_KEY`.

**Why.** The goal asks for a rotate command and the operator needs a way to make the first key.

**Result.** 10 CLI tests pass (`packages/cli/test/operator-key.test.ts`); the doctor screen's buttons open both forms; the whole `@engram/cli` project passes, 1,209 tests and 1 skipped. A two-site mutant (the stale-key pre-check and the cleanup both removed) and the log-folder check removed are each killed.

**Consequence.** Nothing.
