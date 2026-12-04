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
  - packages/cli/src/hook-install.ts
  - packages/cli/test/mcp-install-review.test.ts
supersedes: none
---

**What.** With `--hook`, a hook file the hook installer refused left `.mcp.json` and the approval already written, and `--json --hook` printed a JSON document followed by text.

**Why.** The hook ran through the hook command after the install had written its files; found by the review's probes.

**Result.** `hook-install.ts` splits `installInto` into `prepareInto` (every check, no write) and the write, and exports `hookPlan`; the installer plans the hook with its other files, so a refusal writes nothing and the hook is one change of the same report and JSON document. Two tests fail on the earlier code; the hook installer's own tests pass unchanged.

**Consequence.** Card E8.20's tool gets the hook in the same report.
