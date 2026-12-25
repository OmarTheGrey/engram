---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/architecture.md
  - scripts/check-prose.ts
  - scripts/test/check-prose.test.ts
supersedes: none
---

**What.** The second review found eighteen middle dots in `docs/architecture.md` (six lines of the Layers diagram and the Adapter block) written twice as UTF-8: bytes c2 b7 had become c3 82 c2 b7, shown as a capital A with a circumflex before each dot. The base had none; the lines' text had not changed, only their bytes.

**Why.** Most likely a Windows PowerShell write of the file during the first fix pass or a rebase, which read UTF-8 as the ANSI code page and wrote it back. `make lint-docs` checked em dashes, conflict markers and the AGENTS.md copy, not encoding.

**Result.** The bytes were restored from the base; the file's diff is now the two intended edits alone. `check-prose.ts` gains `findMojibake`, tested first (it failed, then passed); it flags the six lines in the old file and none in the repository.

**Consequence.** `make lint-docs` now fails on prose encoded twice.
