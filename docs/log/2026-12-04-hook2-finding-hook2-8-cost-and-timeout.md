---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/src/no-bypass/paths.ts
  - packages/cli/src/tui/snippets.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-8: a 300-line heredoc with variables took 20 s on the branch, 9.9 s on main, near the hooks' timeouts.

**Why.** `canonical()` ran file system calls for every word, root and folder; and a timed-out hook lets the call through where `onFailure` is not `block`.

**Result.** canonical's answers are cached per call and the words deduplicated: 92 ms at 300 lines, 315 ms at 1,000 (the review's `timing.mts`). The installer writes `timeout: 60`; a command over 65,536 characters naming a protected anchor is refused unread. Removing the bound fails its test.

**Consequence.** Both harnesses' documented timeout behaviour is in ADR 0014 and 0022.
