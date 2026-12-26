---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - docs/log/2026-12-23-gv40-decision-surfaces.md
  - docs/log/2026-12-24-gv7-finding-kit-and-batch.md
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** Points left to this card. GV50's note that the AI SDK middleware lacked GV40's retriever: closed (`retriever`). GV7's kit empty context: closed (`UndecidedRecall`). GV50's proposal 17, kit explain and check: closed. GV40's counts in the CLI and TUI text output: not closed. The card's paths name neither, and GV52's triage (row 17) assigned them to card GV24, whose branch gives them to card GV24b. Met on the way: `memory_guard` recorded no workload step, so an agent's memory_simulate left out its guards; closed.

**Why.** The orchestrating session's notes and GV52's triage.

**Result.** Recorded.

**Consequence.** Card GV24b holds row 17.
