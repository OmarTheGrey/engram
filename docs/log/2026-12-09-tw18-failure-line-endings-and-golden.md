---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/answer-hold.golden.json
  - biome.json
supersedes: none
---

**What.** Two failures on the way. `biome check --write packages/core` reformatted the new golden JSON (arrays inlined), and the byte-for-byte test failed; and Python edits on Windows wrote CRLF into `dogfood.ts`, `routes.ts` and card TW16's golden, which failed its byte test.

**Why.** The golden was not in biome's ignore list, as the other goldens are; Python's text mode writes CRLF on Windows.

**Result.** The golden restored from the first commit and added to `biome.json`'s ignores; the files converted back to LF, later edits written with `newline`; `git ls-files --eol` clean.

**Consequence.** Edit files on Windows with LF kept, and check `--eol` before a byte test.
