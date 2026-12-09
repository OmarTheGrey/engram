---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/pi-extension/src/tag.ts
  - packages/pi-extension/test/harness.ts
supersedes: none
---

**What.** The pi extension's context handler defuses every tag opener in any message that is not a memory_* result, so card TW15's evidence block reached through another tool would lose its markup, and its text would stay in the session.

**Why.** Review round 2's defects 3 and 5: only the extension's rebuilt results carry `<engram:` markup, and memory text lives in the record, not the session.

**Result.** `ProducedResults` takes further governed names (empty unless the option is on), a result can be recorded as a placeholder with the text shown, and summaries leave governed results out; the acceptance test shows the evidence reaching the model and not the session.

**Consequence.** None.
