---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/server/test/twin-ask.test.ts
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/twin-ask.test.ts
  - packages/cli/test/twin-ask.test.ts
supersedes: none
---

**What.** Card TW15's label names the person by id without `person:` ("An AI system sent this reply about dana."), so every unknown-alike comparison of an ask had to neutralise the bare name too.

**Why.** Those tests replaced only `person:<id>` with a placeholder; the refusal for a person who exists and one who does not then differed in the label alone.

**Result.** Five comparisons (the server's, the withhold suite's, the leak suite's, MCP's and the CLI's) now neutralise both forms; nothing else in the answers differs, so ADR 0068 decision 4 holds: the name is the one the asker typed.

**Consequence.** A display name in the label must stay off the refusal, as card TW15's renderer already keeps it.
