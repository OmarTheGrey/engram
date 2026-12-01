---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** No surface injects `PlaneDeps.digestKey` yet: the workspace opener (`openWorkspace`, used by the CLI, serve, mcp and the hook) and the pi extension build their Plane without one, so their adoption events still carry the plain sha256.

**Why.** The card's files are core's; a key needs a home outside the log (a per-workspace key file the opener creates with a random key on first use, or a flag), which is the opener's and the documentation's change, with its own tests.

**Result.** The core mechanism is in and tested; the surfaces' behaviour is unchanged.

**Consequence.** A follow-up card wires a key into `openWorkspace` and the pi extension's log opener (keeping it stable per log, outside it), and says in `engram doctor` whether one is set.
