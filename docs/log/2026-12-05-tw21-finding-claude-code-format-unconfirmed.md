---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/claude-code.ts
  - docs/readings/litreview/repo-work-trace-export-formats.md
supersedes: none
---

**What.** Card TW21 could not confirm Claude Code's transcript schema from the vendor.

**Why.** The card asks for a finding for each format detail the readers could not confirm.

**Result.** Anthropic's page names the file and its contents, not its entries. The entry types and the markers of injected text come from two open-source readers at pinned commits; that `version` is the CLI's version is inferred; whether pastes appear expanded, and `history.jsonl`'s fields, are unverified. The reader refuses an unknown type and a version outside 1.x and 2.x.

**Consequence.** A vendor change fails closed, naming what it saw; the reader is then updated by a card.
