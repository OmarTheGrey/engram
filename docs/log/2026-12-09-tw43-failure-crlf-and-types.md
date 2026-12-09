---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/test/twin-ask.test.ts
supersedes: none
---

**What.** Files edited by a Python script on Windows were written with CRLF line ends, and `make lint`'s `tsc` refused passing the client's `TwinEvidence` to `@engram/tag`'s functions, which take core's type, in the view's test; biome asked for its formatting.

**Why.** Python's text mode on Windows writes CRLF; the client's and core's types differ in detail though the same at runtime.

**Result.** Git normalised the committed blobs and the working copies were converted back; files are now written with `newline=""`; the test casts the synthetic packets as the surfaces do.

**Consequence.** None for the code; scripts that edit the repository on Windows set the newline.
