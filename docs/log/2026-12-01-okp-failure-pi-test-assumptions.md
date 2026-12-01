---
date: 2026-12-01
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/pi-extension/test/operator-key.test.ts
supersedes: none
---

**What.** The pi extension test first looked for the read item's text in the tool result, then gave each session a fresh store; both failed.

**Why.** The memory tools keep item text out of the transcript, and reads go through the store.

**Result.** The test reads through the extension's own plane (`wrapPlane`) over one shared store; 3 pass.

**Consequence.** Nothing.
