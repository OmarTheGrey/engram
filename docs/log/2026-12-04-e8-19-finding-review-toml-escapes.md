---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
supersedes: none
---

**What.** A Codex table header spelled with an escape (`[mcp_servers."\u0065ngram"]`) was not seen as the engram table, so the installer appended a second definition that Codex would refuse to load.

**Why.** The key scanner kept a backslash escape's next character instead of decoding it (review, M1).

**Result.** TOML's escapes are decoded in quoted keys (`\b \t \n \f \r \e \" \\`, `\xHH`, `\uXXXX`, `\UXXXXXXXX`); an unknown escape or a surrogate refuses the file. The escaped unmarked table is now refused as foreign.

**Consequence.** None beyond the test.
