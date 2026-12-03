---
date: 2026-12-03
author: claude-agent
type: finding
card: RN2
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/deps.md
  - packages/runner/package.json
  - "npm view @earendil-works/pi-durable@1.3.0 dependencies license"
supersedes: none
---

**What.** `@earendil-works/pi-durable`, which card RN2 builds on, is not in the workspace: no `package.json` names it, `pnpm-lock.yaml` has no entry and `docs/deps.md` no row.

**Why.** The card's brief stops before code when the package is missing, since adding a pin needs agreement first (rule 11).

**Result.** Version 1.3.0, the pi pin, is on npm (MIT, published 2026-10-15). Its packed README and types have what the card needs: `Harness`, `defineTask` with a checkpoint per phase, and SQLite and JSONL storage. Pinning it adds two packages to the lock, `@earendil-works/chord` 1.3.0 (MIT) and `@silvia-odwyer/photon` 0.3.3 (Apache-2.0, WASM); its other dependencies are already there. Latest is 1.7.0, past the pi pin.

**Consequence.** RN2 waits for agreement to pin 1.3.0 in `packages/runner` only, with its `docs/deps.md` row. No code was written.
