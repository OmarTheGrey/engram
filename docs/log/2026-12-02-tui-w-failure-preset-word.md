---
date: 2026-12-02
author: claude-agent
type: failure
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/no-policy.test.ts
  - packages/cli/src/tui/asks.ts
supersedes: none
---

**What.** `no-policy.test.ts` failed: `asks.ts` named a preset, through `parseArgs`' option `strict: false`.

**Why.** The guard refuses any preset name in the TUI's source, the word `strict` included.

**Result.** The option was dropped: `parseArgs` is strict by default, and an unknown flag now falls back to no positionals inside the try.

**Consequence.** None; the guard did its job.
