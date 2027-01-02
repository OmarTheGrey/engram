---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/answer-bytes.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** On Claude Code and Codex the agent profile's reads gave the model ids and scores and no memory; on Codex a refusal gave its outcome and neither reason nor next step. On other harnesses twenty CLI tools gave a headline and none of their answer.

**Why.** Each result had a text and a structured content that said different things. Claude Code and Codex show a model the structured content alone when there is any; others the text alone.

**Result.** An answer in data is the same JSON in both parts; one in words is in the text alone, its fields in `_meta` for a program. Every tool call of the package's tests is held to it.

**Consequence.** Condition C7's tools never had structured content, so no registered result moves. No harness was run with a model: the rule is from Codex's source and Claude Code's issues.
