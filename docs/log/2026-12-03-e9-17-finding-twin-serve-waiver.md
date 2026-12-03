---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/dogfood.md
  - packages/cli/src/serve.ts
  - docs/decisions/0042-verified-actors.md
supersedes: none
---

**What.** The twin procedure's `engram serve` command had no `--insecure-loopback`, so it refused to start: "the server needs authentication ... or --insecure-loopback", exit 2.

**Why.** Card E8.12 (ADR 0042) made a server without credentials start only under that waiver, after the twin procedure was written; the procedure's text was not updated.

**Result.** Run on this machine against a scratch folder: exit 2 without the flag; with it the Knowledge server started and served the procedure. The twin command and the line it prints now carry the flag.

**Consequence.** Without the fix every member would have met the refusal on day 1 of both dogfoods. No other twin command changed.
