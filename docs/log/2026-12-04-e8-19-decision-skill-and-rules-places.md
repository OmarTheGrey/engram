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
  - packages/mcp/skill/rules.md
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: none
---

**What.** The skill goes in each harness's documented skills folder, and the five rules in its always-loaded instructions: their own file where a rules folder loads (`.claude/rules/engram.md`, `.cursor/rules/engram.mdc`), else a marked block in `AGENTS.md` or `GEMINI.md`.

**Why.** A skill loads only when its description matches, and not every client shows a server's instructions, so the five rules need one channel that is always on.

**Result.** Every harness the installer writes for reads skills natively as of 2026-12-04, so the brief's `.engram/skill/engram/` fallback serves `generic` only. The skill folder is marked by a manifest; a foreign folder or rules file is refused; the block never changes a byte outside it, line endings kept.

**Consequence.** `--no-skill` and `--no-rules` opt out.
