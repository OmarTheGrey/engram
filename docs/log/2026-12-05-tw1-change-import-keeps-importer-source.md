---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW1
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/portable-import.test.ts
  - packages/core/test/unit/export/otel.test.ts
  - packages/cli/test/twin-import-source.test.ts
  - "make test-one T=packages/cli/test/twin-import-source.test.ts"
supersedes: none
---

**What.** For card TW1, `importKind` takes the importer's source; `importedWrite` gives the import actor the least trusted of claim, `import` and that source, and the item the row's own ceiling as its claim.

**Why.** An agent's import must be its own content.

**Result.** Before: an agent's pasted row was `import`. After: `model`, the write's reason "source model, the importer's, less trusted than import", and the grant denied under `engram/write/grant`; bob reads nothing, in process and under the loopback waiver; with credentials the tool's import is refused. The CLI names its importer `user`, so `engram import` is unchanged; no source counts as `model`. `memory_import` tells the agent so. The core test covers all 56 (claim, importer source) pairs. No invariant added: the oracle never sees the importer, so that property is tested on `importedWrite`. No registered byte moved.

**Consequence.** None for the presets.
