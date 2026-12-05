---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW31
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/origins.ts
  - packages/cli/test/subject-export.test.ts
  - docs/bundle.md
supersedes: docs/log/2026-12-05-tw31-decision-import-and-inspector.md
---

**What.** A version 2 row's class now lowers what an import records: an `inferred`, `external` or `adopted` row is written with its ref ending `#portability=<class>`, read from every save of the content. The inspector still does not show the class, for the reason given before.

**Why.** The review's probes showed an adopted row and another person's statement became the person's `provided` after a round trip. A ref mark needs no schema change and no side table to register for erasure; recording kind `external` instead would be refused in person scope under medium, breaking E9.16's whole-bundle round trip.

**Result.** The round trip gives every class back equal. A forged mark lowers only its own row; a `provided` claim is never read. A version 1 bundle has no classes and imports as before.

**Consequence.** A person cannot launder another's words through an export and an import of a version 2 bundle.
