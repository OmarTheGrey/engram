---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/conditions.ts
  - packages/runner/src/replay-validate.ts
supersedes: none
---

**What.** The agent folder path given to `DefaultResourceLoader` and `createAgentSession` stays `<cwd>/.pi-agent`; it is now never made.

**Why.** The card must not move a cache key or cassette. pi derives resource lookups from the agent folder; keeping the path keeps everything pi derives from it as it was, and pi only reads it. Pointing it elsewhere would need a proof that no request changes, for no gain.

**Result.** The runner project replays every committed cassette with no miss; `h4-request-identity` and `h1-drift-fixture` rerun to their MANIFEST sha256s.

**Consequence.** None.
