---
date: 2026-12-01
author: claude-agent
type: finding
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/stores.ts
  - packages/runner/src/mem-inv-probe.ts
  - packages/runner/test/temp-leak.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/runner packages/runner/test/temp-leak.test.ts -t Letta
supersedes: none
---

**What.** Two `engram-runner-letta-*` folders dated 2026-11-02 sat in the lead's temporary folder, each a Letta git repository with store content. Whether the runner leaks them was unverified (review of TMPLEAK).

**Why.** The review asked whether a Letta store run in a test leaves its folder.

**Result.** It does not: two new temp-leak cases run MEM-INV-Bench's probe on Letta, one succeeding and one whose session fails, each in a private temporary folder, and both leave nothing (`closeStore` in the probe's `finally`). Removing that `closeStore` fails both, leaving an `engram-runner-letta-*` folder. A third folder seen at 19:09 was a live run, gone a minute later. The two old folders postdate the close-after-session commit of 2026-10-29, so a process stopped mid-run is the likely source, which no `finally` covers.

**Consequence.** A backlog row: the lead deletes them by hand. `make clean-temp` does not touch them.
