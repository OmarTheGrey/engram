---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/signal.ts
  - packages/mcp/test/skill-calls.ts
supersedes: none
---

**What.** Two choices. The Signal port names the account holder's messages with no id (Signal marks them), others' as `recipient:<id>`, never a contact's name or number, and makes a mention (U+FFFC), which Doppelganger resolves to "@Name", `[member]`. The skill's memory_ingest example sits in a section marked `<!-- engram-call cli: [...] -->`.

**Why.** Names are never redacted, so the port adds none. memory_ingest is a CLI tool, absent from packages/mcp's test profile.

**Result.** packages/mcp's skill tests skip a marked section (its name check first failed on `memory_ingest`); packages/cli/test/mcp-cli-tools.test.ts runs it on the CLI's served MCP with the named fixtures copied in, and it passes.

**Consequence.** Resolving mentions to names, and leaving the ingest tool without an example, were the alternatives; both rejected.
