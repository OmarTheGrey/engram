---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW21
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/skill/engram/references/governance.md
  - packages/cli/src/tools/ingest.ts
  - packages/mcp/test/skill-tools.test.ts
supersedes: none
---

**What.** Card TW21 names `engram ingest stage` in the skill's governance reference as the person's own command, with no tested `engram-call` example.

**Why.** The card offered that or extending the skill tests to the CLI's tools. An agent's stage is its own `model` content (card TW1), which no grant can share, so the skill should send the person to the command, not teach the agent to stage. `memory_import` and `memory_erase` are not in the skill either.

**Result.** The line says what the ingest tools do through an agent and why the person stages their own words. The tools are tested in `packages/cli/test/mcp-cli-tools.test.ts`, the leak probe included.

**Consequence.** A later card that brings the CLI's tools into the skill tests can add an example.
