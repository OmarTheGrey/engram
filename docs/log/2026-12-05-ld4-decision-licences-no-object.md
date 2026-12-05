---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: LD4
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0064-any-licence-terms-on-record.md
  - docs/conventions/absorption.md
supersedes: none
---

**What.** ADR 0064, on the lead's words of 2026-12-05: "licenses and stuf are no object since this is a student project", "if theres some open source project we can make use of go for it". No licence rules a source out; its terms are kept on record.

**Why.** ADR 0037's list of eight permissive licences kept Honcho, Khoj and WeClone (AGPL-3.0), screenpipe and three non-commercial data sets to ideas only, for a commercial future this proof of concept does not have.

**Result.** Decisions 1 and 2 of ADR 0037 are superseded. A copy or port from any licence keeps its register row and header comment; any licence outside the permissive list also keeps a `NOTICE` entry stating what it asks. A file holding copyleft code is under that licence, kept in its own file where practical.

**Consequence.** ADR 0063's decisions against integrating a twin engine are reopened by `docs/research/twin/07-integration-reopened.md`.
