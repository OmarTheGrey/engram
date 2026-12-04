---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** A variable the check does not know stands for any folder: a word it starts is judged on its literal tail, and a walk over it, or a whole path held in it, is left out of reach rather than refused.

**Why.** Refusing every walk or read over an unknown variable would refuse `find $GOPATH`, `cat $SOMEDIR/src/a.ts` and `awk '{print $1}'`; a variable assigned in the command is known, and hooks run each command in a fresh shell.

**Result.** `cat $SOMEDIR/.engram-keys/x` is refused; `cat $SOMEDIR/src/a.ts` and `cat $SOMEDIR` pass.

**Consequence.** If wrong, an agent with a variable naming the home folder set outside the command walks it; backlog row "A walk over a folder in an unknown variable".
