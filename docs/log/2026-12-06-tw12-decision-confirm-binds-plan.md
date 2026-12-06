---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/src/agent/profile.ts
  - packages/cli/src/commands.ts
  - packages/mcp/test/twin-grant-facet.test.ts
  - packages/cli/test/grants-facet.test.ts
supersedes: none
---

**What.** The confirming step of a facet grant confirms the plan the person read, not only the arguments. On the CLI, the plan prints a sixteen-character code (a digest of the facts, their versions and rules, and the change) and `--confirm <code>` acts only while a fresh plan has that code. Over MCP, a tool's `confirm` may return `{ text, bound }`; the token binds `bound` (the plan's facts and versions) with the arguments, a second call whose plan rests on anything else spends the token and does nothing, and the run acts on exactly `bound`.

**Why.** ADR 0060's tokens bind arguments, and the CLI's other confirm flags are bare switches; a facet's facts change without the arguments changing, so either would act on a plan nobody read.

**Result.** Tested on both surfaces: a fact rewritten or filed between plan and confirm grants nothing.

**Consequence.** ADR 0060 amended; tools with string plans are unchanged.
