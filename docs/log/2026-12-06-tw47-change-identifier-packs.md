---
date: 2026-12-06
author: claude-agent
type: change
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/identifiers.ts
  - packages/core/src/policy/secrets.ts
  - packages/core/test/unit/policy/identifiers.test.ts
  - "make test-one T=packages/core/test/unit/policy/identifiers.test.ts"
  - "make redteam"
  - packages/core/test/unit/schema.test.ts
supersedes: none
---

**What.** For card TW47, `content_guards.identifier_packs` adds check-digit detectors for Brazil's CPF, Canada's SIN, China's resident identity number, India's Aadhaar and Singapore's NRIC or FIN, ported from Doppelganger, as rows of the personal-data guard.

**Why.** A detector that checks the digit holds a real number and lets a random digit string pass (ADR 0039's amendment of 2026-12-06).

**Result.** 30 tests pass in `identifiers.test.ts`; `schema.test.ts`'s pin of the guard options names the new field. With the option absent `guardRulesFor` returns `GUARD_RULES` itself. Pilot-run code edited: `schema.ts`, `policy/secrets.ts`, `policy/diff.ts`, `policy/cedar.ts` (a comment), `index.ts`. The one registered row whose config sets `content_guards`, `h1-redteam.json`, was rerun with `make redteam` and keeps its MANIFEST sha256.

**Consequence.** Corrected 2026-12-09: TW22's redactor reads every pack through `guardRulesFor`; core's ingest screen still scans `GUARD_RULES`, and the gate holds a staged row's pack the policy names. TW30 decides on the twin profile.
