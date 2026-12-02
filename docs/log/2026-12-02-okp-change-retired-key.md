---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/keys.ts
  - packages/core/test/unit/crypto/rotate.test.ts
  - packages/server/test/operator-key.test.ts
supersedes: docs/log/2026-12-01-okp-finding-restart-after-rotation.md
---

**What.** Review finding OKP-1: `checkLiveOperatorKey` also refuses any operator key an allowed `engram/keys/rotate-operator` event of the log names as retired (`retiredOperatorKeys`), so `ensureDataKey`, the digest insert, the opener and the rotate command refuse it, and a rotation refuses to go back to it.

**Why.** A rotation of a log holding no live wrapped key (every data key shredded, the digest key unwrapped) left no trace of the retired key, so a surface holding it wrapped a new person's key under it.

**Result.** The review's case passes on SQLite and Postgres (`rotate.test.ts`, 19 tests), and the opener refuses the old file after a zero-key rotation; the check removed fails 2 core tests. The printed stale-surface line and ADR 0051's amendment item 5 now state it truly.

**Consequence.** Nothing.
