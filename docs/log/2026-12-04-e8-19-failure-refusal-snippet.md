---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** Fifteen refusal tests first failed: a refused config file printed no entry to paste.

**Why.** The fallback that printed the entry called the installer again under print, which read and parsed the same refused file and threw again.

**Result.** Fixed with `snippetFor`, which builds the entry from the request and the layout alone and reads no file; the tests pass.

**Consequence.** A refusal always ends with the entry a person or agent can paste by hand.
