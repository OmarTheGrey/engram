---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/mail.ts
  - packages/ingest/README.md
supersedes: none
---

**What.** A mail is the person's by its From header alone, which any sender can set. A message in her inbox whose From is her own address is staged as hers, its words grantable once she accepts the candidate.

**Why.** Neither mbox nor EML carries a trustworthy sender; DKIM and the receiving server's headers would need a network check and a trust model this card does not have.

**Result.** Documented in the module comment, the ingest README, the CLI help and AGENTS.md: point the reader at her Sent folder, where every message is hers, rather than her inbox.

**Consequence.** The candidate review before acceptance remains the last check.
