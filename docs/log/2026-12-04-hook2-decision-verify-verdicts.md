---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
  - packages/core/test/unit/no-bypass.test.ts
supersedes: none
---

**What.** Every probe of the verification's new.txt, emit.txt and link4.txt is a row of `no-bypass-hook2-verify.test.ts` with its verdict under both readings; link2.txt and link3.txt run against a real link in `no-bypass.test.ts`; worst.mts's three commands are generated in `no-bypass-hook2.test.ts`.

**Why.** The coordinator asked for every probe as a test row.

**Result.** 60 rows: six allows, each intended (`grep -f -` reads patterns, jq opens nothing, `./tool completion bash` is a program run by name, `xargs -a list.txt` and `cat list.txt | xargs` read paths from a file); `ln -s /c/Users up` is tested on Windows with the real path module.

**Consequence.** None.
