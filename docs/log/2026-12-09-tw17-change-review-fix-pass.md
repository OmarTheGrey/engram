---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/citations.ts
  - packages/core/src/plane/twin-answer.ts
  - packages/mcp/test/twin-answer.test.ts
  - packages/cli/src/tui/screens/twin-answer.ts
  - packages/core/test/unit/twin/citations-review.test.ts
supersedes: none
---

**What.** The review's nine findings closed, test first: gaps and conflicts under the citation rule (`checkReply`, `agreed()` checks them); twin_disclosures shows what the twin said; control characters dropped; lookalike ids uncited; title fallback; a claimed review refused; MCP outcomes and next lines; an MCP surface test; one answer per ask. Built: the asks waiting on every surface (a picker in the terminal), inference highlighted beside the evidence.

**Why.** The review of card TW17, two findings blocking.

**Result.** Pilot-run code edited: `packages/core/src/twin/citations.ts`, `plane/twin-answer.ts`, `plane/disclosures.ts`; `packages/pi-extension/src/extension.ts`, `tools.ts`, `twin-answer.ts`. Registered bytes: see the measurement entry of this date and the final replays.

**Consequence.** Card TW18 holds answers at the same seam.
