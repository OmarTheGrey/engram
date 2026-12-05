---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/codex.ts
supersedes: none
---

**What.** Card TW21 could not confirm Codex's rollout format from documentation.

**Why.** The card asks for a finding for each format detail the readers could not confirm.

**Result.** OpenAI documents only that threads persist in `~/.codex/sessions`. The line types, the history modes and the prompt's event come from Codex's source at a pinned commit; the release that first wrote `cli_version` lies between 0.32 and 0.36, unchecked. The reader refuses an unknown line type or history mode.

**Consequence.** A vendor change fails closed, naming what it saw; the reader is then updated by a card.
