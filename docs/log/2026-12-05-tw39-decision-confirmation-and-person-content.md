---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - docs/tasks/TW8.md
  - docs/tasks/TW42.md
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** `confirmation` is a block holding one `delegated` switch (`OptionSwitch`, off or on), and `procedures.person_content` is `{ threshold }`, a number above 0 and at most 1, both strict objects.

**Why.** ADR 0063, decision 5, names one option, allowing delegated confirmation; a block rather than a bare switch leaves room for TW8's ADR to add how such acts are attested without moving a top-level key. The switch takes card E2.14's words, so YAML 1.1's `on` gets the quoting hint. TW42 measures an overlap, which a threshold of 0 would trip on any candidate and one above 1 never; how the overlap is measured is TW42's.

**Result.** Cases for both in `load-options.test.ts`, the quoting hint among them.

**Consequence.** A further field in either is a schema pull request.
