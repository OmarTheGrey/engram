---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** Interpreter one-liners (`python -c`, `node -e`, `perl -e`, `ruby -e` and the like) that name a protected path in a string literal are refused, matched on the literal from the path's anchor segment, with `+` joins removed and the text cut at commas and brackets.

**Why.** The brief recommends it, and a one-liner reaches a file the shell check cannot see through `open(home + '/.engram-keys/x')` or `os.path.join(home, '.engram-keys', 'x')`.

**Result.** Seven one-liner probes are refused; `python -c "print(1 + 1)"` and `node -e "console.log(process.version)"` pass.

**Consequence.** If wrong, a one-liner printing a protected path's name (`print('.engram-keys')`) is refused, a pinned cost.
