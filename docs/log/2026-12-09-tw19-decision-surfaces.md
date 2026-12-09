---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/profile.ts
  - packages/ui/src/Voice.tsx
  - packages/pi-extension/src/voice.ts
supersedes: none
---

**What.** The CLI takes one registry entry, `twin voice [act]`, as one palette row; the terminal interface reaches it from the profile screen's new Voice button; the inspector gains a Voice panel on the viewer's own lane; pi gets three extension tools behind `voice` and `/engram-voice`, a command.

**Why.** Card TW11 used an entry per act; seven palette rows for one screen's worth of acts would crowd the palette. Home at 120x40 is full (card TW13's comment), so the profile screen carries the button.

**Result.** The palette frames and the README's recording moved by one row; `make tui-screens` retook the profile, twin, palette and line screens (the doctor screen's random key and worktree path left as they were).

**Consequence.** A richer TUI screen of its own is backlog work.
