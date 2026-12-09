---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/mcp-cli-tools.test.ts
  - packages/cli/src/tools/ingest.ts
supersedes: none
---

**What.** The `memory_ingest` tool of `engram mcp` took no git or review source, though `engram ingest stage` did.

**Why.** The twin plan's rule 8 asks that every operation an agent can do through the CLI be doable through the MCP server.

**Result.** The tool now takes `git`, `emails`, `reviews`, `logins` and `include_others`, the repository and the review file checked as `paths` is, the same checks as the CLI's flags (`gitSource`, `reviewsSource`). An agent session's git rows are recorded as `model`, never `import`, and nothing is cached; a path outside the allowed folders is refused. The tool's description was shortened to keep the CLI tools within their 4,500 character budget, and the skill's governance reference names the new flags.

**Consequence.** Nothing further.
