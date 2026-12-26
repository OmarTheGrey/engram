---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/cli/src/registry.ts
  - packages/cli/test/policy-history.test.ts
supersedes: none
---

**What.** `POST /events`'s summary and `engram events --help` now say that a recorded membership change is shown to the actor it changed and not to its recorder. The test that every command writing nothing leaves the log as it was now also covers a command that writes nothing only under one of its flags: it fails when such a flag has no case, and gained cases for the batch selections of `review approve` and `review reject` and for `twin interview --dry-run`.

**Why.** The second review found the sentence out of date since the first fix pass, and the completeness check blind to a flag.

**Result.** The generated API files and the help golden follow. The strengthened test failed with eight uncovered flags, then passed; no command was found to write.

**Consequence.** `mcp install --print` is excepted by name, since it opens no log.
