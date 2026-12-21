---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/retention.ts
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** All of the fourth review's findings closed. Blocking: eviction reasons are redacted under the option, both eviction channels are declared kept, a withheld item is never named, and three eviction cases are in the kit. Non-blocking: four "undefined" wordings, a settings selector test that checks effects, the audit note, and the broken-log refusal. Nothing is left open.

**Why.** The fourth review found a readable-scope budget no pair reached.

**Result.** Pilot-run code edited: `packages/core/src/plane.ts`, `plane/retention.ts`, `policy/retention.ts`, `audit/report.ts`; `packages/server/src/routes.ts`, `workspace.ts`. Registered bytes: the option is absent from strict, medium and permissive, whose decisions are unchanged; the withhold wording needs a withhold in force. The 14 fixture replays and the GateMem bench made zero new calls. Five plants, all caught.

**Consequence.** A fifth review.
