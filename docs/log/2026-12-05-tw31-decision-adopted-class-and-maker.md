---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW31
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/adopt.ts
  - docs/bundle.md
  - docs/decisions/0063-the-employee-twin.md
  - docs/log/2026-12-05-tw38-finding-store-file-adopted-as-import.md
supersedes: none
---

**What.** Beyond the card's mapping by kind, a fifth class, `adopted`, and a maker read from the log: content adoption found and the person never wrote or accepted is `adopted`; a `user` or `import` statement another principal made is `external`; a reviewer's promotion keeps its source's maker; the person's import actor counts as the person. Decided by the orchestrating session's builder, under the lead's words of 2026-12-05.

**Why.** Adoption records the store's owner as actor at kind `import`, so the kind alone calls any file dropped into a folder the person's (card TW38's finding). The names follow card TW6's standings: `inferred` is `guessed`, `external` and `adopted` are its own.

**Result.** `--portable` leaves `adopted` out; the person makes a memory portable by writing it through the plane. `document` and `tool` stay `observed` whoever recorded them, since connectors record them.

**Consequence.** ADR 0063 amended.
