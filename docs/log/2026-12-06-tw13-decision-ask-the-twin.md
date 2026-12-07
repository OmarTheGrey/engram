---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0068-ask-the-twin-as-the-asker.md
  - packages/core/src/plane/twin.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** ADR 0068, accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05: a twin is asked by one `Plane.read` as the asker, narrowed to the items the person owns when the read is judged and to what the read filter admits; the answer is evidence (ids, standing, validity, the admitting membership or grant) or one refusal; an unverified asker is refused.

**Why.** ADR 0063 decisions 6 to 8 left the refusal rule, the waiver and "the person's items" to the card.

**Result.** The refusal is the same text, shape and read event for not shared, an ended or wrong-class grant, nothing that matches and no such person (`packages/core/test/unit/plane/twin.test.ts`, `packages/core/test/property/twin-ask.test.ts`). The CLI in process and stdio MCP take the caller as the replay rule does.

**Consequence.** Cards TW14 to TW17 and TW43 build on `TwinEvidence` and the read id.
