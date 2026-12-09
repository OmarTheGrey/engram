---
date: 2026-12-08
author: claude-agent
type: change
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/mail.test.ts
  - "make test-one T=packages/ingest/test/mail.test.ts"
supersedes: none
---

**What.** `@engram/ingest` gained six readers (mbox, EML, ICS, Slack, and Telegram and WhatsApp ported from Doppelganger), a redactor of third parties' identifiers, and `engram ingest --me` and `--include-received`, with the same two arguments on the MCP tools.

**Why.** Card TW22: a person's mail, calendar and chats, staged as her own words only, with third parties pseudonymised (ADR 0063, decision 4).

**Result.** The acceptance test passes, 16 of 16: her paragraph staged, quotes not, an address pseudonymised the same way each time, attendees counted, received mail external only on request, and zero third-party identifiers in any grantable row. Pilot-run code edited: `packages/core/src/index.ts`, which only exports `scan` and its types from `policy/secrets.ts`, unchanged. Card TW47's check-digit detectors join the `pii` rules once TW47 merges.

**Consequence.** Card TW24 can filter these batches by source.
