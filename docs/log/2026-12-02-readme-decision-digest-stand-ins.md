---
date: 2026-12-02
author: claude-agent
type: decision
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/scripts/tui-video.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Log verify's 64-digit digests are written as stand-ins in the recording.

**Why.** A fresh log draws its chain salts and digest key from node:crypto (`keepLogChain` and `keepLogDigestKey` in `packages/server/src/workspace.ts`, ADR 0038). So the log id, head and root differ on every run, and nothing injects them. Making them injectable would touch the server's opener for a recording.

**Result.** `standIns` replaces each distinct 64-hex value with the sha256 of `engram tui-video <n>`, numbered in order of first appearance. A value repeated across frames gets the same stand-in, and nothing else is changed (a unit test checks both).

**Consequence.** The recording's digests are not the run's own. The script's header comment says so.
