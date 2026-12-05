---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW4
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/attestations.ts
  - packages/server/src/routes.ts
  - packages/ui/src/EventTable.tsx
  - packages/cli/src/tui/screens/events.ts
  - "make test-one T=packages/server/test/attestation-view.test.ts"
supersedes: none
---

**What.** Card TW4: `Plane.eventAttestations` joins `event_attestations` to the visible timeline; POST /events/attestations; `engram events --attestations`; `memory_events` with `attested`; the inspector's badge column, legend and "Whose act" panel; the terminal interface's column, on by default.

**Why.** No surface read the rows, so a person's act and an agent's delegated act looked alike.

**Result.** Before: no answer named a method. After: a delegate key's write reads `your agent`, source model; a person's key `your key` with its id; a CLI act `unattested`. /events keeps its bytes; `make api-check` is clean.

Pilot-run code edited: packages/core/src/plane.ts, packages/core/src/index.ts, packages/core/src/plane/attestations.ts (new), packages/server/src/routes.ts, packages/server/src/contract.ts.

Registered bytes: none moved; `make test-invariants` and every project's tests pass, and only the unregistered `h1-leakage` row moved.

**Consequence.** None for the presets.
