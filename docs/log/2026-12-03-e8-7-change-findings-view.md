---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Findings.tsx
  - packages/view/src/findings.ts
  - packages/ui/test/findings.test.ts
  - test/e2e/findings.e2e.test.ts
  - fixtures/workspaces/findings/workload.json
  - pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/findings.e2e.test.ts
supersedes: none
---

**What.** The inspector's findings view at `#/findings`: open findings grouped by lint and scope, the most serious first, each with its item (content only when the read filter returns it), message, evidence, and a resolve form (three labelled radio actions, a scope select, provenance fields); the plane's decision takes the focus.

**Why.** Card E8.7's goal; the grouping, the suggested action and the form reading are pure, in `@engram/view`, so the TUI can share them.

**Result.** The Playwright test passes 7 of 7 on a new fixture workspace: sam's move of dana's item is a deny event and the finding stays; dana retires (by the keyboard), moves and adds provenance, each one allowed write event, each finding gone; eve sees none. A broken projection fails 3 of them. The UI tests pass 8 of 8.

**Consequence.** TUI and CLI parity is a backlog row.
