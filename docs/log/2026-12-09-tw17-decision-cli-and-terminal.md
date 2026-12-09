---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/profile.ts
  - packages/cli/test/twin-answer.test.ts
supersedes: none
---

**What.** `engram twin answer <read-id> [<question>]` shows an ask's evidence and contract; with `--reply` and `--model` it submits prose; the profile screen's Answer an ask opens it.

**Why.** The brief asks for the fullest version and the terminal interface where it makes the feature visible; a person whose model runs elsewhere can paste its prose here.

**Result.** Without `--reply` nothing is appended; a record needs the store's flags, as `engram write` does, since it is one write to the store. The owner's record prints and shows each answer's text, label first (the view's `answerLines`, the inspector's rows as React text, tested escaped).

**Consequence.** None.
