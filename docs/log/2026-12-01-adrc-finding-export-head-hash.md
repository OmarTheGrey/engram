---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/bundle.md
  - packages/core/src/plane/export.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A bundle export records no chain head hash.

**Why.** ADR 0038's consequences say backups and exports record the head hash they were taken at; the bundle header holds format, version, time, exporter, policy and rows.

**Result.** Only the audit report reads the head.

**Consequence.** A follow-up of the export card, a bundle version 2 (backlog, card ADRC section).
