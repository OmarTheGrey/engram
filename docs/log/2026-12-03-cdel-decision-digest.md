---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/adapter.ts
  - packages/adapters/test/conformance/suite.ts
supersedes: none
---

**What.** The expectation is `recordDigest(item)`: sha256 over the canonical JSON of the item as `read` returns it, store_ref included, defined once in core.

**Why.** An item hash needs no new field on read and is what adoption already judges; a store-native token (an ETag, a git blob id) would; passing the whole item lets two adapters compare differently; a predicate would run core code inside an adapter's lock.

**Result.** The purge passes the digest of the listed record, so the suite requires a list and a read of one record to digest alike ("deletes by the digest of the record as list returns it"). A touched imported file whose derived `valid_from` moved reads as changed, which errs towards keeping.

**Consequence.** Nothing else; if a store gains a native token, it can map the digest to it inside its adapter.
