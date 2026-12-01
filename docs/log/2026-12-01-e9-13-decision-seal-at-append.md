---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Sealing happens where bodies are stored (`appendEvent`), and the event returned to callers is plaintext.

**Why.** One place to seal and every parse to open covers events, projection and chain without threading keys through every call; returning sealed events would break every surface.

**Result.** What a surface mirrors from a returned event (a pi session entry) is plaintext; ADR 0051's amendment says so.

**Consequence.** If pi's mirror must be sealed, the extension mirrors the stored form in a later card.
