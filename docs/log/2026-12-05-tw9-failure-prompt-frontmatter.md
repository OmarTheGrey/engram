---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW9
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/prompts/twin-interview.md
  - packages/pi-package/test/install.test.ts
supersedes: none
---

**What.** The first `/twin-interview` template was not listed by pi at all.

**Why.** Its description held an unquoted colon (`description: The twin interview: build ...`), which is not valid YAML, and pi drops a template whose frontmatter does not parse, with no error.

**Result.** The install test (`get_commands` over RPC) listed `/engram-interview` and `/engram` but not `/twin-interview`; quoting the description fixed it, and the test now pins both names.

**Consequence.** A template's frontmatter is quoted when it holds a colon.
