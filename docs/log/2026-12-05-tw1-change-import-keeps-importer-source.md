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
  - packages/cli/test/twin-import-source.test.ts
  - "make test-one T=packages/cli/test/twin-import-source.test.ts"
supersedes: none
---

**What.** `importKind` takes the importer's source; `importedWrite` gives the import actor the least trusted of claim, `import` and that source, and the item the row's own ceiling as its claim.

**Why.** Card TW1: an agent's import must be its own content.

**Result.** Before: an agent's pasted row was `import`. After: `model`, the write's reason "source model, the importer's, less trusted than import", and the grant denied under `engram/write/grant`; bob reads nothing, in process and over `--server`. The CLI names its importer `user`, so `engram import` is unchanged. `memory_import` tells the agent its rows cannot be granted, with a `next:` line. The core test covers all 56 (claim, importer source) pairs. No invariant was added: the oracle sees the import actor, never the importer, so "never more trusted than its importer" is a property of `importedWrite`, tested there. No registered byte moved.

**Consequence.** None for the presets.
