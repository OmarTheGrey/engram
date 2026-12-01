---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** The diff's baseline is the workspace's policy (--policy in process, the server's with --server), as simulate's is. The ceiling defaults to the baseline, so a candidate opening anything the policy in force does not fails. Exit codes: test 0 all passed, 1 a case failed; diff 0 within, 1 widens; 2 is usage, including a suite that does not load, at its line. The routes take the parsed suite as JSON (core's CaseSuite schema), never YAML text, and refuse an unresolved name or an option nothing builds (400), as simulate refuses it.

**Why.** One baseline rule across simulate and diff; CI can gate a policy change on the exit code; the contract stays typed.

**Result.** `engram policy diff --candidate permissive` exits 1 with 19 widenings against medium; `--ceiling permissive` on medium exits 0.

**Consequence.** If a ceiling should never default, a missing --ceiling becomes usage.
