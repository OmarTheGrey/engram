---
date: 2026-12-01
author: claude-agent
type: failure
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/read.test.ts
  - packages/adapters/test/plane/acceptance.test.ts
  - packages/runner/test/b3.test.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** Withholding the out-of-reach count from the returned read event failed 28 core tests and 16 elsewhere (adapters' acceptance, B3, MCP's explain audit, the TUI's explain flow, the CLI parity suite).

**Why.** They read the count off the event `Plane.read` returns, or held the answer's reason equal to the log's.

**Result.** Each now reads the log's record for the count and the shown form for the answer; none was weakened: each also asserts the answer carries no count.

**Consequence.** The returned read event and the log's differ in that clause only, which `read.test.ts` pins.
