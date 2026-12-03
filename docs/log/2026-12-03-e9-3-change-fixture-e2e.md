---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - fixtures/workspaces/knowledge/workload.json
  - test/e2e/knowledge.e2e.test.ts
  - pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/knowledge.e2e.test.ts
supersedes: none
---

**What.** A fixture Knowledge workspace under the Knowledge profile itself, with a scripted judge, and a Playwright test that follows the lineage from the document to an item to dana's read, and supersedes the conflict by the keyboard.

**Why.** The card's acceptance: lineage from source to item to read, and a resolution that writes an event and closes the finding.

**Result.** 4 tests pass in Chromium: dana's lineage lists exactly her read events whose answer returned the item; sam sees neither dana's note nor her reads; an outsider sees nothing; the supersede appends one allowed write of the earlier item, held as a candidate by the profile, and the conflict and its finding leave both lists.

**Consequence.** `make test-e2e` runs it; AGENTS.md's line names it.
