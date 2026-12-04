---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/paths.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - packages/cli/src/hook.ts
supersedes: none
---

**What.** Before this card, the Claude Code and Codex hooks refused every shell word naming the project folder when the project lay inside the home folder: `git add .`, `ls .`, `find . -name '*.ts'`, `rg foo .`.

**Why.** The CLI hook passes `below: [project, home]`, and `ancestorOfRoot` counted a folder strictly inside any one of them, so the project (inside home) holding `.mcp.json` was a hit, against R3-13's own statement. The mcp tests pass `below: [cwd]` only, so none saw it.

**Result.** Fixed in core: a folder that is one of `ancestorsBelow` is no hit. Reverting the fix fails 17 of the unit file's 208 tests.

**Consequence.** A developer's everyday commands pass in a hooked session again; card E8.20's key folders change nothing here.
