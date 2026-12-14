---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/test/conformance/suite.ts
  - packages/cli/src/commands.ts
  - packages/cli/test/client.test.ts
supersedes: none
---

**What.** Under the option the read's `filtered` is removed, and `@engram/kit` passed it to the memory tag, which wrote `filtered="undefined"`. The CLI's read and guard printers wrote "undefined filtered", and a subject report's missing withheld count printed as undefined.

**Why.** The first fix stripped the attribute in the MCP tools only; the other consumers of removed fields were not searched.

**Result.** The kit strips the absent attribute as the MCP tools do, the tag's bytes unchanged when the option is off (`packages/tag` untouched). The kit conformance suite and the AI SDK's run again with the option on, and fail on "undefined" or a filtered attribute; the CLI printers omit the count. Each test was seen failing first.

**Consequence.** The inspector's explain panel says the counted format is absent when counts are nulled, which reads as an older read.
