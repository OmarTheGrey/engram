---
date: 2026-12-02
author: claude-agent
type: decision
card: TUI-W
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/tui/__frames__/home-120x40-default.txt
supersedes: none
---

**What.** The command-level `card` field is removed from the 14 entries whose cards have merged (E8.8, E2.20, E9.14, E9.15, E9.16, E8.17, E9.10); flags keep theirs.

**Why.** The field means "in flight", and Home showed `E9.10` beside Harness memory and "Card E9.10, in flight" in its detail pane, though E9.10 merged. Flag-level markers show only as a form field's hint and move many frames; they are left as a finding.

**Result.** Home's 120x40 frames lose the marker; no other frame moved for it.

**Consequence.** A card in flight may still set the field; it is removed when the card merges.
