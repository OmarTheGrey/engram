---
date: 2026-12-03
author: claude-agent
type: change
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/log/2026-11-26-x20-finding-pi-ai-status.md
  - packages/runner/test/answer-refusal.test.ts
supersedes: none
---

**What.** The X20 finding's evidence no longer names paths inside the hashed pnpm store folder: it cites the runner's test of the mid-stream error and names the two pi-ai and openai files in words.

**Why.** `make lint-docs` checks every evidence path exists, and `node_modules/.pnpm/<hash>` exists only under the default store layout; the review of card E1.6c found lint-docs failing in a copy installed with a shorter store (the one embedded Postgres needs on Windows).

**Result.** `make lint-docs` passes here; the entry's body is unchanged. `research/thesis/drafts/limitations.md` still quotes the old paths until the next `make thesis`.

**Consequence.** Nothing else; no backlog row is needed.
