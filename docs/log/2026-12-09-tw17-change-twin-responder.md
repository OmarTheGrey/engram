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
  - packages/pi-extension/test/twin-answer.test.ts
  - packages/core/test/unit/twin/citations.test.ts
  - packages/core/test/unit/plane/twin-answer.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** Card TW17 built: core's `checkCitations`, `twinAskEvidence` and `answerTwin` (card TW18's seam inside), answers in the owner's record; pi's `twinAnswer` option and `/twin-answer`; `POST /twin/ask` labelled; two routes, two MCP tools, a prompt, a skill loop, `engram twin answer`, the terminal's and the inspector's views, leak probes.

**Why.** ADR 0063 decision 7, and the lead's words of 2026-12-05 and 2026-12-09.

**Result.** Pilot-run code edited: `packages/core/src/index.ts`, `plane/twin.ts`, `plane/disclosures.ts`, `dogfood.ts`; `packages/pi-extension/src/extension.ts`, `tools.ts`, `tag.ts`, `index.ts`. Registered bytes: with the option absent a session's tools and system prompt equal the base code's snapshot and `parity.test.ts` is unchanged; every `RUNNER_FIXTURES` replay and `make bench BENCH=gatemem` made 0 new calls. Only `h1-leakage.json` moved, by its script.

**Consequence.** Cards TW18, TW43, TW50, TW52 and TW56 build on it.
