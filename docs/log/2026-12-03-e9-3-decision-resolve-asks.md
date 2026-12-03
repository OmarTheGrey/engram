---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Knowledge.tsx
  - packages/view/src/knowledge.ts
supersedes: none
---

**What.** Each resolution in the inspector asks first, naming both items and what the write does, and the supersede button is disabled with a note when no close is proposed; the findings view stays the place for a move or provenance.

**Why.** As card E8.7's retire asks (its review finding E8.7-10); a resolution changes shared knowledge.

**Result.** The question takes the focus, Keep both writes nothing, and the decision takes the focus after, all exercised by the keyboard in Chromium.

**Consequence.** Nothing in core depends on it.
