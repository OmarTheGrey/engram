---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/test/unit/no-bypass-names.test.ts
  - packages/core/test/unit/no-bypass-operators.test.ts
supersedes: none
---

**What.** The first form of the operators missed `ROOT=${PWD%/*}; cat $ROOT/mem/a.md` on Windows, and values set just after a quote or partly in quotes. The review found both.

**Why.** The check holds the folder as Windows writes it, with backslashes, and the shell's pattern has a slash, so nothing matched and the value stayed whole. The card's tests of operators run on made-up POSIX folders. An assignment was looked for after a space or a separator, so not in `bash -c 'P=xem; ...'`.

**Result.** Values are worked on as the shell writes them, a quote may stand before a name, and a value is read as its quoted and bare parts together. Of 1,500 generated operators, bash named the store by one in 41, and all 41 are refused.

**Consequence.** The first of the two is an ordinary idiom, not a trick. Tests of it run on real folders.
