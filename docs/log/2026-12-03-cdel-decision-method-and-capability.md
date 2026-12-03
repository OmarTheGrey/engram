---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/XXXX-conditional-delete.md
  - packages/core/src/adapter.ts
supersedes: none
---

**What.** The contract gets an optional method and a required capability, not one of them alone, and an ADR rather than an amendment to ADR 0010.

**Why.** The method is what closes the window; the capability says whether it closes it (Mem0's does not), so a store with a best-effort method still narrows the purge's window to its own two calls instead of falling back to the re-read. The shape is a choice another card could make differently (a flag only, a conditional write), so it is ADR XXXX, with dated amendments to ADR 0010 and ADR 0013.

**Result.** Five stores claim atomicity, Mem0 does not, the simulation and store-less workspaces have no method.

**Consequence.** Making the method required would force every third-party wrapper to implement it; optional keeps them working through the re-read.
