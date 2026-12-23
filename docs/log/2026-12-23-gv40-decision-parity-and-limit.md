---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV40
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/server/src/disclosure.ts
  - docs/tasks/GV8.md
supersedes: none
---

**What.** On the candidates path timing parity (card GV8) and noninterference (card GV31) are stated as not holding for the composed system; a guard takes at most 200 proposed ids, twice the largest cap.

**Why.** The plane's answer to one list depends only on what the asker may read, as the kit's untagged pairs show; but the retriever choosing the list has seen hidden items, and the guard opens every held id's row before judging reach, so its time grows with hidden ids proposed. Two hundred allows twentyfold oversampling at the default cap in one bounded statement. Under the lead's words of 2026-12-23: "innovate and enhance previous parts you may come across and overall strive for making the whole product holistically perfect".

**Result.** A line in `NONINTERFERENCE_LIMITS`; GV8 amended; the module comment puts the retriever inside the organisation's trust boundary.

**Consequence.** No claim covers the retriever.
