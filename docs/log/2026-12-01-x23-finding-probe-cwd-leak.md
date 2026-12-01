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

**What.** Every GateMem probe session leaves its working folder, `engram-rn1-*`, in the system's temporary folder, holding `.pi-agent/auth.json` and `.pi-agent/models-store.json`.

**Why.** Found when the check's test asserted that a run leaves no folder behind. `probeOn` removes the folder in its `finally`, but pi writes those two files afterwards (presumably on dispose), so the folder comes back.

**Result.** This machine's temporary folder held 43,899 of them on 2026-12-01: no memory content, no key, only pi's empty stores. X23's test asserts only on the stores' own folders (Letta, files, MCP memory), which `closeStore` removes. The behaviour predates X23 and is not changed here.

**Consequence.** For the orchestrator: a runner card could wait for pi's write before removing, or root every session's cwd in one run folder removed at the end. No cache key moves, since the cwd is `{cwd}` in every request.
