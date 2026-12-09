---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/runner/src/extract.ts
  - packages/twin-agpl/package.json
supersedes: none
---

**What.** `promptParts` loads the Honcho prompt from `packages/twin-agpl` by a relative path (`../../twin-agpl/src/index.ts`), not as a workspace dependency of the runner.

**Why.** The card keeps the AGPL package out of the runner's declared dependencies, so it is loaded only when a config names `honcho-agpl`.

**Result.** The import works in the repository and its tests pass, but the runner's `package.json` does not name the package, so a tool that reads dependencies (a bundler, a licence scanner) does not see the AGPL code the runner can load. Left as is in this pass.

**Consequence.** A later card may declare it as an optional dependency, or name it in the runner's README, so the licence boundary is visible to tools.
