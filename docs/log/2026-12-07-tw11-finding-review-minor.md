---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts\n  - packages/mcp/test/withhold.test.ts\n  - packages/mcp/test/skill-calls.ts\n  - packages/cli/src/commands.ts\n  - packages/cli/test/withhold.test.ts\n  - AGENTS.md\nsupersedes: none
---

**What.** The review's smaller findings (F5). `twin_withholds` was annotated read-only, but its release and resume arguments append events, so it is now annotated as writing (ADR 0060's row amended). The skill-call classifier calls an answered listing with no event ok. CLI errors from the withhold routes no longer start with "Plane.withhold:". AGENTS.md's `make test-invariants` line names generator 6. On the survivor count, no committed TW11 entry states one (grep over every TW11 entry and commit message); this fix pass's measurement names both, `I1-status-ignored` and `I1H-store-delete-skipped`.

**Why.** A host may auto-approve a read-only tool.

**Result.** Tests cover the annotation and the CLI's words.

**Consequence.** None beyond the card.
