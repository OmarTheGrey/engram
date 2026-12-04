---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - test/e2e/mcp-install.e2e.test.ts
  - packages/cli/src/mcp-install.ts
supersedes: none
---

**What.** The e2e case first failed: the installed server exited at once, and the client saw only "Connection closed".

**Why.** The entry carried `--root memory` without `--owner`, and `engram mcp` refuses a files store without one ("the files store needs --owner"), exit 2.

**Result.** Found by launching the written command by hand. Fixed by giving a person actor's folder its owner (decision entry on the identity default), with a unit test; the e2e case then passed.

**Consequence.** An install's entry is now launched end to end before the card claims it works.
