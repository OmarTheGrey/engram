---
date: 2026-12-01
author: claude-agent
type: change
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/live.ts
  - packages/runner/test/live.test.ts
  - docs/tasks/PC6.md
supersedes: none
---

**What.** A model id's colon becomes `_` in its live cassette folder's name only (`packages/runner/src/live.ts`), so H4's free columns, `...:free` on OpenRouter, can run live; card PC6's steps, acceptance and head note now name each member command and say M1's column is read from H1's rows (findings N-3 and N-4).

**Why.** The runner refused any path part outside `[A-Za-z0-9._-]`, so `pilot-h4-f1.json` and `pilot-h4-f2.json` could not run.

**Result.** Two new tests pass each free member through `liveConfig`, its model id unchanged and its folder free of colons; with the mapping removed both fail ("does not name a safe directory"). A colon-free id maps to the same path as before, so no registered config's folder or cache key moves; the runner project passes.

**Consequence.** Card PC6 can run all three members.
