---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/data.ts
  - packages/cli/test/tui/parity-surfaces.test.ts
supersedes: none
---

**What.** Erase is a button on the export screen and verify-receipt a button on the log verify screen.

**Why.** Home is full; erasure is the subject access export's counterpart, and receipt verification sits with the log and audit report checks.

**Result.** Erase's form is generated, so the router's confirmation for an erase runs before it; the person is never prefilled.

**Consequence.** Card TUI-W may move them.
