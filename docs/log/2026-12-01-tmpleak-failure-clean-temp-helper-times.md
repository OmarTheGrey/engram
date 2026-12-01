---
date: 2026-12-01
author: claude-agent
type: failure
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** The first run of the clean-temp refusal test failed: two folders meant to be refused were reported as recent.

**Why.** The test helper set old times on the paths it named but not on the intermediate folders `mkdirSync` made (`.pi-agent/sessions`, `auth.json.lock`), which kept the real clock's time, so the age guard kept them.

**Result.** The helper now stamps every entry, deepest first, then the folder; the test passes 8 of 8.

**Consequence.** None for the script.
