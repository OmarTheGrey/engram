---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/core/src/plane/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** The refusal an uncited answer renders as is taken from the evidence packet when the packet carries it, and otherwise filled from a template in `packages/tag` whose declared type is `typeof TWIN_REFUSAL`, core's constant, imported with `import type`.

**Why.** The card asks for the refusal from TW13's packet, core imported for types only, and one source. An evidence packet carries `refusal: null`, and surfaces rely on that (`e.refusal ?? e.disclosure` in the CLI and MCP), so the packet could not change; a value import from core would break the tag's purity.

**Result.** The compiler holds the template to core's text byte for byte: one changed character fails `tsc` with TS2322 (tried and reverted). The test compares every refusal with core's `twinRefusal`.

**Consequence.** A change to TW13's refusal wording fails the tag's typecheck until the template follows.
