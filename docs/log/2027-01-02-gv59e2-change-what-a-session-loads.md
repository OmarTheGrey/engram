---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/built.test.ts
  - packages/cli/src/choices.ts
  - packages/cli/src/tools/ingest.ts
supersedes: none
---

**What.** `engram mcp` no longer loads, at each start, the readers of mail, calendars and chats, the gateway, doctor and the installers; the tool that needs one loads it. `memory_context` asks its five questions at once.

**Why.** A harness starts a session many times a day and waits for its first answer.

**Result.** 1,425 files to 1,364 from source, 36 to 31 built. The words those tools list are held to their owners' by type and by test, which caught a wrong port.

**Consequence.** What is left of a start is Node, the schemas and the log's opening.
