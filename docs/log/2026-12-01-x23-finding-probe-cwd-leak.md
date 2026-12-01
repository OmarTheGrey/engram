---
date: 2026-12-01
author: claude-agent
type: finding
card: X23
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/gatemem-probe.ts
  - packages/runner/test/request-identity.test.ts
supersedes: none
---

**What.** Every GateMem probe session leaves its working folder, `engram-rn1-*`, in the system's temporary folder. Each one holds `.pi-agent/auth.json` and `.pi-agent/models-store.json`.

**Why.** Found when the check's test asserted that a run leaves no temporary folder behind. `probeOn` removes the folder in its `finally`, but pi writes these two files there after the removal (presumably on dispose), so the folder comes back.

**Result.** This machine's temporary folder held 43,899 such folders on 2026-12-01. They hold no memory content and no key, only pi's empty model and auth stores. X23's test now asserts only on the stores' own folders (Letta, files, MCP memory), which `closeStore` removes. This behaviour is older than X23, and nothing here changes it.

**Consequence.** For the orchestrator: a runner card could wait for pi's write before removing the folder, or give every session a cwd under one run folder that is removed at the end. Fixing it touches no cache key, because the cwd is replaced by `{cwd}` in every request.
