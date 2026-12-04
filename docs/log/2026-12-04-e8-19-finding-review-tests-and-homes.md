---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-install-review.test.ts
  - packages/cli/test/mcp-install.test.ts
  - packages/mcp/test/skill.test.ts
  - docs/deps.md
supersedes: none
---

**What.** Review M9 and M10: a weak hook assertion, no junction tests, a frontmatter read by regex, COPILOT_HOME ignored for skills, Codex's AGENTS.override.md unread, and Claude Desktop's Microsoft Store path unnamed.

**Why.** Junctions need no privilege on Windows, so a refusal of one is always tested; a YAML parser reads the frontmatter as harnesses do.

**Result.** The hook test checks `hook <harness> --root <absolute>`, the actor and `onFailure`; two junction tests; `yaml` 2.9.1, already core's, is a devDependency of packages/mcp (deps.md row extended); COPILOT_HOME holds the config and skills; the block goes in AGENTS.override.md where Codex reads it; the MSIX config is named.

**Consequence.** None beyond the tests.
