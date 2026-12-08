---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Generator 7's first run found the delegation test's own model wrong: generator 2's `decide` op refused as the in-process authority actor without stating its delegation, so a question asked of Dana was declined by an agent step.

**Why.** The MCP profile's authority client sends the delegation header, which the server turns into `delegated`; the test's in-process call had no such flag, and before card TW16 no refusal read it.

**Result.** The op now passes `delegated` for an agent, as card TW8's confirm op does; a refusal of anything but a question decides as before, so generators 1 to 6 are unchanged.

**Consequence.** Every in-process governance act of the test states its delegation.
