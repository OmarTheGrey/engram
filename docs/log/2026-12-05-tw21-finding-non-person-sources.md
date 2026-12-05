---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/claude-code.ts
  - packages/ingest/src/readers/codex.ts
  - packages/ingest/src/readers/chatgpt-export.ts
  - docs/readings/litreview/repo-work-trace-export-formats.md
supersedes: none
---

**What.** The review fix pass of card TW21 checked the fields that tell a session no person drove.

**Why.** The review found harness- and agent-written prompts staged as the person's.

**Result.** Verified in Codex's source at 3ce8141a: `SessionMeta.source` is `cli`, `vscode` (the default), `exec`, `mcp`, custom, internal, a subagent or unknown, beside `thread_source`, `parent_thread_id` and `agent_role`. Verified in chatgpt-exporter at 0e3768c3: `author.name` is typed for tools only. Not verified: Claude Code's `entrypoint` (`cli`, `sdk-cli`, `sdk-ts`, `sdk-py` in open readers; Anthropic's pages name neither it nor `userType`), so any value but `cli` fails closed, a VS Code session's prompts included; named ChatGPT user messages; pi has no such field.

**Consequence.** Such turns are counted `automated` or `named` and never staged.
