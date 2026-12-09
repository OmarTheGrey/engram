---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/citations.ts
  - packages/core/src/plane/twin-answer.ts
  - packages/pi-extension/src/twin-answer.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** The citation check is core's `checkCitations`, and card TW15's label and stamp reach `answerTwin` as an injected renderer; `packages/tag` is not changed.

**Why.** The card puts the check in core and its Guard leaves tag to card TW15, while tag imports core for types only, so core cannot call tag. Injecting the renderer, as a model call is injected, keeps the decision and the record in core and the words in tag.

**Result.** Core holds TW15's rules (plain text, inline citations only, the inference mark) and adds recovery; its text carries only exact evidence ids, so TW15's `twinProseAnswer` renders it to the same outcome, and `answerTwin` refuses a renderer looser than the check. The pi extension and the server each pass the same eight-line renderer.

**Consequence.** The server now depends on `@engram/tag`, a workspace package already on MCP's and the kit's paths.
