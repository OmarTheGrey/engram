---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW21
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/stage.ts
  - packages/ingest/src/sources.ts
  - packages/core/src/ingest.ts
  - packages/core/src/receipt.ts
  - packages/server/src/erase.ts
  - packages/cli/test/ingest.test.ts
  - packages/ingest/test/review.test.ts
supersedes: none
---

**What.** The review fix pass of card TW21 closed one blocking and eight further findings.

**Why.** The independent review probed each.

**Result.** An agent's stage caches nothing, so the person's later stage writes its rows as `import` (1). The cache is tied to its log, `<.engram>/ingest/<ingestLogKey(the log's id)>/<person>/` (2). SDK, `exec`, `mcp` and subagent sessions and named ChatGPT authors are not the person's (3). Core's `screenStaged` runs the guards' secret and personal-data rules before any write, whatever the policy (4). `--since` compares instants (5). A failed cache deletion exits 1 and is named in the report; the receipt carries an `ingest-cache` target (6). Files stream a line at a time; skipped files are said with reasons (7). Paths, sizes and times are printed, kept and named in each locator; `--allow-outside` and `--dry-run` were added (8). Headers, entries and the README were corrected (9).

**Consequence.** The leak row was rerun.
