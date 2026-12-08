---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/src/extract.ts
  - packages/runner/test/extract.test.ts
supersedes: none
---

**What.** The config's model id pattern allowed `#`, so a name such as `scripted/x#span=0-1` would add a forged part to each candidate's locator, which ends `#model=<id>`.

**Why.** The review's probe showed the id is written into the locator as given.

**Result.** `EXTRACT_MODEL_ID` now allows a plain provider segment and an id of letters, digits and `. _ ~ - : @ + /` only. The new test refuses ids with `#`, a space, `,` and `=`, and accepts the repository's own forms, among them `openrouter/anthropic/claude-haiku-5.5:batch` and `openrouter/~anthropic/claude-sonnet-latest`.

**Consequence.** The runner's other configs keep their looser pattern; they write no locator.
