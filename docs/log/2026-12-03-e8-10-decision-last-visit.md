---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/ScopeDiff.tsx
  - packages/view/src/diff.ts
supersedes: none
---

**What.** The screen's first point defaults to the viewer's last visit to that scope's diff, the time its last answered comparison was judged to, kept in the browser's local storage under `engram.diff.visit:<viewer>:<scope>`; without one, the server's default, a day before its clock.

**Why.** The plane keeps no per-viewer state and records no diff, and a last visit is a per-viewer convenience; storage that throws or is empty falls back to the server's default.

**Result.** The Playwright test checks a reload starts from the time the last comparison reached.

**Consequence.** Another browser or a cleared one starts from a day ago.
