---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/ui/src/data.ts
supersedes: none
---

**What.** Core builds each action's next version from the projected item; the inspector sends only a finding id and an action. Add provenance sets the hash to the strict content hash of the item the ref names when the actor may read it, else keeps it.

**Why.** The inspector sees items through disclosedItem, with grants narrowed for anyone but the owner, so a version built there would change grants and be refused; building it is logic (rule 1). A ref naming a readable item with a stale hash would raise source-changed at once.

**Result.** Every surface that adds a resolve calls one function. Cost if wrong: a caller wanting a hash of its own cannot give one.

**Consequence.** ADR 0055, decision 4.
