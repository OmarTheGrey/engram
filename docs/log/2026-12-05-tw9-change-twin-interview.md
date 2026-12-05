---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW9
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/server/src/routes.ts
  - packages/cli/src/twin.ts
  - packages/cli/src/tui/screens/interview.ts
  - packages/ui/src/Interview.tsx
  - packages/pi-package/src/interview.ts
  - packages/mcp/src/agent/tools.ts
  - "make test-one T=packages/cli/test/twin-interview.test.ts"
supersedes: none
---

**What.** Card TW9: the interview script in core (eight topics, twelve questions, each with facet, key, hint and why), `POST /twin/interview` and `POST /twin/interview/answer`, `engram twin interview`, a terminal screen, an inspector panel, pi's `/engram-interview` and `/twin-interview`, and over MCP `twin_interview`, `twin_interview_answer` and the prompt `engram_twin_interview`.

**Why.** ADR 0021 promised an interview and none existed (finding F13).

**Result.** The acceptance test passes (10 cases), with core, view, route, CLI, TUI, pi, MCP and e2e tests. Pilot-run code edited: `packages/core/src/index.ts`, `packages/core/src/twin/interview.ts` (new), `packages/server/src/routes.ts`, `packages/server/src/contract.ts`. Registered bytes: `Plane.read`, `Plane.write`, the tag and the pi extension untouched; the C7 snapshot test and `make test-invariants` pass; only the unregistered `h1-leakage` row moves.

**Consequence.** Cards TW7, TW8, TW10 and TW27 build on it. Ctrl+c stops the terminal interview as `/quit` does.
