---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/mail.test.ts
  - packages/ingest/test/redact.test.ts
  - packages/cli/test/ingest.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - "make test-one T=packages/ingest/test/mail.test.ts"
supersedes: none
---

**What.** The review fix pass of card TW22, after merging post-dogfood (card TW23's `ingestKind` now carries `--include-received` as `others: external`). Closed: the external deny stated and pinned per policy, the report saying why; both crashes; both reference leaks; six redaction misses; the MCP surface (a `me` stage, a confirm token for `include_received`, a tested skill example). Built: localised quote stripping, pseudonym numbers out of the dedup key, the dry run's pseudonym table on stderr, accepted events, the stdin confirmation and `--yes`, the LINE and Signal readers.

**Why.** The reviewer's findings on pull request #300, and the lead's rules: everything through the MCP, the fullest version built.

**Result.** The gates pass. Pilot-run code edited: `packages/core/src/index.ts` (one more export, `GUARD_RULES`, unchanged). Registered bytes: none moved; no registered config reads `packages/ingest`; `packages/core/test/unit/policy/` passes untouched.

**Consequence.** Ready to merge into post-dogfood.
