---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/attest.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** A delegated act is marked in `event_attestations` with method `delegated` and surface `mcp_stdio`, widening two TypeScript unions in packages/server; no schema change.

**Why.** An auditor must tell an agent's delegated act from a person's at a terminal. The side table already records who made an event, and its columns are text, so new values need no migration (rule 5).

**Result.** Tested: a delegated grant's event has the row, a content write none; over a credentialed server each act carries its own key's id. A mutant that skips the attestation fails the test.

**Consequence.** In-process CLI acts carry no row, so a row with method delegated is the agent's.
