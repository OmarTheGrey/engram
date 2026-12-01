---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/E8.8.md
  - research/results/MANIFEST.md
  - fixtures/workspaces/approvals/policy.yaml
supersedes: none
---

**What.** The branch goes beyond the card's Files and Guard lines (review finding E8.8-9): it adds `fixtures/workspaces/approvals/`, moves the unregistered `h1-leakage.json` row once, and edits contract.ts, app.ts, format.ts, registry.ts, mcp.ts and the TUI.

**Why.** Recorded so the deviation is accepted knowingly. E8.16's suites fail on an unprobed route, so the row had to move; the other files carry the routes, the command and the screens the card asks for.

**Result.** No registered row, preset, condition, cassette or existing fixture moved: `git diff origin/main...HEAD --stat -- research/results fixtures` shows only `h1-leakage.json`, MANIFEST and the new fixture. The approver-blind gap stays core's (finding `finding-approver-blind`).

**Consequence.** Gate D's knowledge dogfood depends on core giving approvers the candidate's content.
