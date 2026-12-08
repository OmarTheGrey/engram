---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/ui/src/Disclosures.tsx
  - packages/view/src/disclosures.ts
  - packages/mcp/src/agent/tools.ts
  - test/e2e/disclosures.e2e.test.ts
supersedes: none
---

**What.** The inspector lane is a page, "Who was told" at `#/told`, with one lane per reader (most recent first: verification badge, counts, each item told with its grant and whether it still holds), every read and ask in time order below, and a "Who was told this" panel on each item's page. The MCP tool sits on the twin toolset with a 95-character description; no TUI screen.

**Why.** A lane per reader answers the demo's question, who learned what, when and under which grant, at a glance; the panel pairs "who can read" with "who did read". The twin toolset had 101 characters left of its 2,400 budget, so the description fits without amending ADR 0060. The card puts a TUI screen out of scope; the command's generated form reaches it.

**Result.** The e2e test drives the page in Chromium and saves `.engram/e2e/told.png`.

**Consequence.** Card TW43 may reuse the lanes.
