---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0070-the-voice-profile.md
  - packages/core/src/twin/voice.ts
supersedes: none
---

**What.** A voice is a profile fact `{facet: tone, key: voice}` whose value is the profile's lines (`habit: ...`, `exemplar: ...`, `style: ...`), in a fixed order, in its owner's person scope (ADR 0070, decision 1).

**Why.** Card TW6's record check admits exactly `{facet, key, value}`; any other shape would be listed apart as unfaceted, outside card TW7's slot, card TW12's facet grant, card TW11's withhold and card TW8's confirmation. Lines keep each field readable on the profile screen.

**Result.** One open voice per person, by the single-valued tone slot; samples never stored, only masked exemplars and measured numbers.

**Consequence.** Every twin mechanism works on a voice unchanged; the voice's own check runs on the slot (decision entry `check-on-voice-paths`).
