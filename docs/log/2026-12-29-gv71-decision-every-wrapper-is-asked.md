---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV71
chapter: design
pillar: govern
hypothesis: none
evidence:
  - scripts/test/adapter-wrappers.test.ts
  - docs/decisions/0059-conditional-delete.md
supersedes: none
---

**What.** Every adapter spelled out in the repository has each optional method of the contract, or says in a comment inside it why not; the methods are read from the `Adapter` interface.

**Why.** A list kept by hand is what failed. A list in the product, typed against the contract, would have put a test's need into the file another card is changing. Reading the interface asks a new method of every wrapper on the day it is declared.

**Result.** The scan finds eleven adapters that inherit nothing: eight stores, listed by name, and three wrappers. A literal that spreads the store it wraps, or lies over it, inherits and is passed over. Taking the forwarding out again fails it, naming `sealedOnFirstUse`.

**Consequence.** A wrapper built some other way, such as a proxy or one assigned method by method, is not seen; the repository has none that drops a method.
