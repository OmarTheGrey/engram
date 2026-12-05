---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/chatgpt-export.ts
  - packages/ingest/src/readers/claude-export.ts
supersedes: none
---

**What.** Card TW21 could not confirm the ChatGPT and Claude export formats from their vendors.

**Why.** The card asks for a finding for each format detail the readers could not confirm.

**Result.** Neither help article states a format. The shapes come from mohamed-chs/convoviz and pionxzh/chatgpt-exporter at pinned commits; the ChatGPT shard manifest and Claude's ZIP-in-ZIP packing since August 2026 are third-party observations. Each reader refuses an unknown role, sender or content type.

**Consequence.** A vendor change fails closed, naming what it saw; the reader is then updated by a card.
