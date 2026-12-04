---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** A walk over the project is exempt from the protected-path walk rule, so a log or key folder kept inside the project is read by `grep -r PRIVATE .`.

**Why.** The hook's protected list mixes files guarded from writes (`.mcp.json`, settings) with paths guarded from reads (the log, the key folders), and core cannot tell them apart without a second list.

**Result.** The hook's defaults put the log and both key folders under the home folder, so the default setup is covered; `--db ./.engram/engram.db` is not.

**Consequence.** Backlog row "Secrets inside the project": a `secrets` list in `HookScope` and `BypassCheck`, walked everywhere, once card E8.20's edit of the hook's list has merged.
