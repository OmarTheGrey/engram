---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/runner/src/live.ts
  - packages/runner/test/local-live.test.ts
supersedes: none
---

**What.** `MODEL=<an older build's id> REPLAY=1` was refused once the build changed.

**Why.** Found by the review: `replayConfig` checked the fingerprint against the current build, though a replay calls no model and needs no weights, and live.ts's header said a replay reads any build's folder.

**Result.** A replay now checks only the id's form (`local/<name>/<backend>-<12 hex>`) and that the name is registered; a live run still refuses a stale fingerprint. A test replays an old build's folder and refuses an unknown name and a malformed build.

**Consequence.** Recordings outlive a change of runtime or settings.
