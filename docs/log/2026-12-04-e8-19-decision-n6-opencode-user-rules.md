---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review2.test.ts
supersedes: none
---

**What.** `opencode --user` writes its block into `~/.config/opencode/AGENTS.md` when that exists; else into `~/.claude/CLAUDE.md` when that exists, noting that Claude Code loads it in every project; else into a new `~/.config/opencode/AGENTS.md`, noting that opencode then stops falling back to `~/.claude/CLAUDE.md`.

**Why.** opencode.ai/docs/rules (read 2026-12-04): without a global AGENTS.md opencode reads `~/.claude/CLAUDE.md` instead, not beside it, so creating the AGENTS.md would hide the person's CLAUDE.md from opencode. Raised by the second review (N6).

**Result.** Three tests, one per case; two fail on the earlier code, which wrote to the same files without the notes.

**Consequence.** If wrong, a person moves the block; the report says where it went.
