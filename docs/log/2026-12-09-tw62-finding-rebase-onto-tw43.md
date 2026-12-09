---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - AGENTS.md
  - README.md
  - packages/cli/README.md
supersedes: none
---

**What.** Rebasing onto 05a54976 (card TW43) conflicted in AGENTS.md, README.md and the CLI README on the twin ask lines beside the lines this card changed.

**Why.** Both cards edited neighbouring lines.

**Result.** Each conflict kept card TW43's twin ask line and this card's lines; CLAUDE.md copied from AGENTS.md; `make api` after the rebase changed no generated file.

**Consequence.** None.
