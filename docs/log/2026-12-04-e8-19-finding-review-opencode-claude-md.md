---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
  - docs/tasks/E8.19.md
supersedes: none
---

**What.** opencode and generic wrote the rules block into a new AGENTS.md even where the project holds only a CLAUDE.md, which opencode then stops reading.

**Why.** opencode reads CLAUDE.md only in a folder without AGENTS.md, and globally ~/.claude/CLAUDE.md without ~/.config/opencode/AGENTS.md (opencode.ai/docs/rules); found by the review fix pass of 2026-12-04.

**Result.** The block now goes in CLAUDE.md when AGENTS.md is absent and CLAUDE.md is there, at the project and the user level; three tests, which fail on the earlier code.

**Consequence.** No install hides a project's CLAUDE.md from opencode.
