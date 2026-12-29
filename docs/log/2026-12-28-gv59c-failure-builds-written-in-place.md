---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/scripts/bundle.ts
  - packages/cli/bin/engram.mjs
  - packages/cli/test/hook-damage.test.ts
supersedes: none
---

**What.** A build being written, or stopped part way, could turn the hook off without a word.

**Why.** The build wrote its files in place even when nothing had changed, and the launcher only asked whether the first one was there. An empty first file ends at once, with nothing said, and a harness lets such a call go on.

**Result.** The review saw hook files cut short in all of 15 rebuilds, and 21 of 25 killed builds left an empty file in a build still named current. Builds are now written beside and renamed, every file's size is checked, and silence is an answer only when the program says so.

**Consequence.** Tests stop a build at each write, damage each file in two ways and rebuild under running hooks: every read of the store is refused.
