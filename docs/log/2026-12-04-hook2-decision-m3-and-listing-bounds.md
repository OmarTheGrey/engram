---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The out-of-reach list adds `shopt -s dotglob` set in a user profile (M3), and the glob listing's bounds: a link past a folder's first 1,024 entries, or below a `**`'s first level.

**Why.** The check reads only the command; a profile changes how bash expands `*`, and listing every level of a `**` would be unbounded.

**Result.** Stated in ADR 0014's amendment.

**Consequence.** An operator who sets dotglob globally relies on the PowerShell-style reading only where a hook passes it.
