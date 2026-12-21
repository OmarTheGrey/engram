---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/client.test.ts
  - packages/cli/src/tools/noninterference.ts
supersedes: none
---

**What.** The third review found the MCP server over stdio exercised for two classes of tool only, a route tool and a refused one, so a stripped tool, a listed limit or a tool answering the caller's own data could break under the option unseen.

**Why.** The stdio test grew one call at a time with each pass's finding.

**Result.** The stdio session, with and without `--noninterference`, now calls one tool of each class: `memory_read` (route), `engram_log_verify` (refused, with its next line), `engram_doctor` (stripped: under the option it answers the declared list alone), `engram_discover` (a listed limit) and `engram_signing_key_create` (the caller's own data, never its private key). Each session has a home of its own.

**Consequence.** A new class of tool needs a call in the stdio test.
