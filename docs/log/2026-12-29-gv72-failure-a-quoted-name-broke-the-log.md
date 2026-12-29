---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/named-in-log.ts
  - packages/core/src/log/chain.ts
  - packages/server/test/quoted-name.test.ts
  - packages/core/test/unit/log/attested-names.test.ts
supersedes: none
---

**What.** Under the waiver of ADR 0042, one memory and one export broke a log's verification for good. The review of card GV72 found it.

**Why.** An id counted as an older log's wherever its text stood, so a content quoting an odd id made that id a person who may export. The export's attestation was digested over the id and its row kept U+FFFD.

**Result.** An id is a person's only where an event is by it, or carries an item it owns, wrote or was granted. An attestation is digested in the form the database keeps. The sequence is tested on both backends through a served app. An edited actor in an attestation, or in an event's column, is still found.

**Consequence.** Content names nobody. Both faults are closed, since either alone would have come back by another way in.
