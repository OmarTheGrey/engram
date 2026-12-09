---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - scripts/test/no-docker.test.ts
  - scripts/test/core-determinism-rule.test.ts
supersedes: none
---

**What.** On the final base the whole run of seven projects failed one test, the scripts project's "no test source, script or vitest config calls a container runtime", with ENOENT on `packages/core/test/property/.lint-probe-23028-0.ts`.

**Why.** A race between two tests of the scripts project: `core-determinism-rule.test.ts` and `pi-import-rule.test.ts` write a probe file into the core tests' folder for biome to lint and delete it, while `no-docker.test.ts` lists that folder and reads each file; when the delete lands between the listing and the read, the read fails. Nothing of card TW14 is involved.

**Result.** The test passed alone (5 of 5); the other 8,731 tests of the run passed.

**Consequence.** A fix (skipping a vanished file, or writing the probe elsewhere) belongs to a tooling card.
