---
date: 2026-12-01
author: claude-agent
type: failure
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/rv1.test.ts
  - packages/runner/src/journal.ts
supersedes: none
---

**What.** Making `Stopped` a union of the ceiling's stop and the cap's broke `tsc`: rv1.test.ts read `capped.stopped?.provider`, a field the cap's stop does not have.

**Why.** `pnpm exec tsc -p tsconfig.json` printed "Property 'provider' does not exist on type 'Stopped'"; the spend-cap test also typed a cap source as a plain string.

**Result.** The rv1 assertion became `toMatchObject({ reason: "spend ceiling", provider: "faux-live" })`, which checks more than before; the test helper is typed `CapSetting`. tsc is clean.

**Consequence.** Code that reads a stop narrows on `reason` first, as make run's report now does.
