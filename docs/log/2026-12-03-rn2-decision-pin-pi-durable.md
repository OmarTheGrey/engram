---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/deps.md
  - packages/runner/package.json
  - pnpm-lock.yaml
supersedes: none
---

**What.** `@earendil-works/pi-durable` is pinned at exactly 1.3.0 in `packages/runner/package.json` only, with its row in `docs/deps.md`.

**Why.** The orchestrator's decision under the lead's delegation, quoted: "pin "@earendil-works/pi-durable": "1.3.0" exactly, in packages/runner/package.json only, with its docs/deps.md row ... 1.3.0 matches the other pi pins; do not take 1.7.0." An engineering dependency, not money or the pre-registration (`docs/log/2026-12-03-rn2-finding-pi-durable-not-pinned.md`).

**Result.** The lock gains three packages: pi-durable 1.3.0 (MIT), `@earendil-works/chord` 1.3.0 (MIT) and `@silvia-odwyer/photon` 0.3.3 (Apache-2.0); the rest was pinned already. `engram doctor`'s pi pin check (`checkPiPin`) answers ok: "pi-ai 1.3.0, pi-coding-agent 1.3.0, pi-durable 1.3.0, pi-tui 1.3.0: package.json pins and installed copies match docs/deps.md".

**Consequence.** The durable runner can be built under `packages/runner/src/durable/`.
