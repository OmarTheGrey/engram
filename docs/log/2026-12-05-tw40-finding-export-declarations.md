---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/cli/src/import/bundle.ts
  - packages/cli/test/import-export.test.ts
  - docs/bundle.md
supersedes: none
---

**What.** The review's F9: the person's export and subject access export left out their declared opt-outs.

**Why.** They are the person's data (GDPR Articles 15 and 20); they live in a side table, not an item, so no row carried them.

**Result.** A bundle whose exporter declared one is version 3: version 2 with the header's `consent`, the exporter's own declarations, never a colleague's. Version 1 and 2 readers accept exactly their own header fields, so a reader could not tolerate the field: a new version was needed. An exporter who declared none still gets version 2 byte for byte. The importer reads version 3, refuses a list naming another scope, and declares none. The subject access report counts declarations and the agent's.

**Consequence.** Closed; docs/bundle.md describes version 3.
