---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/ui/src/Procedures.tsx
  - packages/view/src/procedures.ts
  - packages/ui/test/procedures.test.ts
  - test/e2e/procedures.e2e.test.ts
  - pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/procedures.e2e.test.ts
supersedes: none
---

**What.** The inspector's Procedures screens: the queue at `#/procedures` and a procedure's page at `#/procedures/<id>` with its SKILL.md, its sessions, every admission and drift event on it, and the admission by a replay file.

**Why.** The card's goal: a candidate queue with validation scores, where admitting from the UI writes a promote event.

**Result.** The Playwright test passes 5 of 5 in Chromium: admitting the candidate D3 admits writes one promote allow under `fixture.procedures/promotion/procedural`, reason "4 of 5 ... meets 4 of 5", and it leaves the queue; D3's failing replay (2 of 5) is refused under `engram/promote/no-evidence`, shown with its reason; an outsider sees none; the waiver refuses an admission. Mutation: presenting as a reviewer for the owner fails two tests.

**Consequence.** The TUI has no such screen (backlog row).
