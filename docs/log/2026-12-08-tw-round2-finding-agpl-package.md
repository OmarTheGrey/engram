---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/twin-agpl/LICENSE
  - docs/decisions/0064-any-licence-terms-on-record.md
  - docs/log/2026-12-08-tw25-finding-agpl-relative-import.md
supersedes: none
---

**What.** Card TW25 (#285) added `packages/twin-agpl`, which holds code ported from Honcho's prompts under AGPL-3.0, with the licence text in its LICENSE file.

**Why.** ADR 0064 allows any open-source licence, and the card kept the package apart so it loads only when a config names it.

**Result.** AGPL-3.0 is copyleft: its terms bind those files and any work that conveys them, or offers them over a network, with them. The runner loads the package by a relative path, so its `package.json` does not name it.

**Consequence.** The lead should know this before `post-dogfood` merges into main.
