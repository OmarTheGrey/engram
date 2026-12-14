---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV3
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** The content digest is `hmac-sha256:<id>:<hex>` under the log's first digest key, over a tagged contentHash; on a log with no key it is a plain `sha256:<hex>` of the same tagged input, as adoption notes are written today without a key. The first key, never the current one, so a rotation invalidates nothing. When a log first gets a key, every digest is rewritten under it in that transaction. A handle that cannot open the key records null; a lookup hashes those rows' bodies, and with an unopenable key hashes the scope's rows.

**Why.** The card forbids a plain hash of person content where the log keeps a key. The tag keeps a digest from equalling any content hash an event, a lint or a residue needle names.

**Result.** Research logs keep no key, so their digests are plain, as their notes are.

**Consequence.** Lookups are exact on every handle.
