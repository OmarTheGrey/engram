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
  - packages/core/test/unit/no-bypass-hook2-precision.test.ts
  - docs/decisions/0014-no-bypass.md
supersedes: docs/log/2026-12-04-hook2-decision-fail-closed.md
---

**What.** Computed or decoded text is refused only where it becomes a command, a command name or a path; the sinks are jq, yq, head, tail, less, more, wc, sort, uniq, cut, tr, od, hexdump, grep, column, fold, nl, tee, the hash tools, `xxd` without `-r` and a `>` redirect; the literal emitters are `ssh-agent` and a plain `<tool> ... completion|init|hook|env|shellenv`.

**Why.** The orchestrator adopted the review's precision rule; awk and sed stay out of the sinks since they run programs.

**Result.** The review's 173 commands end at their verdicts.

**Consequence.** If a sink is wrong, decoded text reaches it and goes no further than stdout; an unlisted consumer is refused, the safe side.
