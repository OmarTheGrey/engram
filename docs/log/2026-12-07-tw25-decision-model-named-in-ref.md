---
date: 2026-12-07
author: claude-agent
type: decision
card: TW25
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/ingest.ts
  - packages/core/src/portable.ts
supersedes: none
---

**What.** An `import` row that extraction lands from a verbatim span names the model that selected it in `provenance.ref`, beside the span. The record's locator becomes `<locator>#span=<start>-<end>#model=<provider/model-id>`. `provenance.model` stays empty on such a row.

**Why.** ADR 0063, decision 4 asks that the selecting model be named. The other option, widening `importedWrite`'s rule, would change `portable.ts`, which a pilot config runs, and would contradict the comment on `Provenance.model`, which says it names a model only for `model` and `compaction` content. The words are the person's, and the model only chose where they start and end. The reference is where the plane already records where an imported row came from.

**Result.** No write path, schema or MANIFEST row changes. `parseIngestRef` reads the batch, source and hash back unchanged, and the span and the model travel inside its locator.

**Consequence.** Anything that reads the selecting model reads it from the reference.
