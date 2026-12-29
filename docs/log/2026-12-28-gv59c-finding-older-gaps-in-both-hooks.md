---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/paths.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The review found spellings of a guarded path that this hook and the one before it both let through.

**Why.** They are of four kinds: Windows' own ways of naming a file that are not a drive or a share, a drive a command defines for itself, the shell's less common expansions, and the CLI run by a bare file name from inside its own folder.

**Result.** None is new, and no verdict differs from the hook before this card. The check guards against accidental reach and a naive bypass, as ADR 0014 says.

**Consequence.** They are card GV70's.
