---
date: 2026-12-01
author: claude-agent
type: finding
card: X23
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/conditions.ts
  - packages/runner/src/replay-validate.ts
  - packages/pi-extension/test/harness.ts
supersedes: docs/log/2026-12-01-x23-finding-probe-cwd-leak.md
---

**What.** pi sessions built in a temporary working folder often leave that folder behind. It holds `.pi-agent/auth.json` and `.pi-agent/models-store.json`, both empty.

**Why.** The cause is shared: `conditionSession` (conditions.ts) gives pi's model runtime an agent folder inside the session's cwd, and so does replay-validate.ts. pi writes the two files after the caller has removed the cwd, presumably on dispose (unverified). The leak is intermittent, a race: the review counted at most 65 new folders over 144 sessions.

**Result.** It affects GateMem's probe (`engram-rn1-*`), MEM-INV-Bench's (`engram-b4-*`), D3's replay validation (`engram-d3-*`) and the pi-extension test harness (`engram-s05-*`). This machine held about 41,400, 17,330, 19,970 and 12,200 of them. No memory content, no key. It corrects the earlier entry (GateMem only) and predates X23.

**Consequence.** A backlog row asks for the fix in `conditionSession` and replay-validate, plus a one-off cleanup. No cache key moves, because the cwd appears as `{cwd}` in every request.
