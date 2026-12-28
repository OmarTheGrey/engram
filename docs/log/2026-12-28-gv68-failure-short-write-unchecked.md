---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/test/log-cut.test.ts
supersedes: none
---

**What.** The CLI wrote a cut's file with one call and ignored how many bytes it took. A short write ended with exit 0, and a rollup's reasons and explanations were gone from the log and from the file.

**Why.** It is older than this card (card GV18). The card's review found it. Node's `writeSync` says a short write only in what it returns.

**Result.** The writer goes on until every byte is taken, refuses when none is, and reads the file back to compare its sha256 before the cut may commit. Tests emulate a short write, one that claims more than it wrote, and a full disk. The MCP tools run the same command, so the same writer.

**Consequence.** A cut reads its file once more. A disk that answers from its cache and loses the bytes later is not caught.
