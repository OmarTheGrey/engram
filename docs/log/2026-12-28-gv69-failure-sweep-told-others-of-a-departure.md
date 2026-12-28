---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/server/test/operations.test.ts
  - packages/cli/test/erase-report.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** The review found that the card's first build named every scope of the log to whoever offboarded a person, and told the people of each scope of that person's departure and of the store's path.

**Why.** A store that cannot list fails for every scope. The build wrote a deny event in each, 42 for one fault, and listed them all in `not_reached`, though the caller may be in only one.

**Result.** One event in the person scope gives the count and the kind of failure. The report names the caller's own scopes and counts the rest, and so for a record not put back. On HTTP, the CLI and MCP a member of another scope sees the same timeline before and after.

**Consequence.** It never left the branch. A failure in a sweep over the whole log is recorded where the act is, never where it failed.
