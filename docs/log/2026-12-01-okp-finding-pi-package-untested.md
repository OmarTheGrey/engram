---
date: 2026-12-01
author: claude-agent
type: finding
card: OKP
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/pi-package/src/extension.ts
supersedes: none
---

**What.** The pi package's wiring of the provider has no test of its own.

**Why.** Its extension reads `homedir()` and `process.env`, so a test would touch the real home, which the card forbids.

**Result.** It is covered by the type check, the opener's tests and the pi extension's tests.

**Consequence.** A test needs the package's extension to take an injected home and environment.
