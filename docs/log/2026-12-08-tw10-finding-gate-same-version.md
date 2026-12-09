---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/evaluate.ts
  - packages/view/src/twin.ts
supersedes: none
---

**What.** The write gate accepts a rewrite at the version already stored: it refuses only a version below it (`evaluate.ts`, the `engram/write/version` check). A writer who read version 1, while another wrote version 2, can write a "version 2" from version 1's content and put the older words back.

**Why.** The check guards against a rewrite going backwards, not against one written from a stale read; no expected version is carried on a write, as `changeGrants` carries one since card TW12.

**Result.** This card does not change core: its two screens check the version they showed against a fresh read before a retire. Every surface that writes a new version from what it read shares the gap (the findings view's resolve, `engram write --file`).

**Consequence.** A core card could add an expected version to `Plane.write`, as TW12 did for grant changes.
