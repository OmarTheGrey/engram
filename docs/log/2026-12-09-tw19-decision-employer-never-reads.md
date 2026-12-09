---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/XXXX-the-voice-profile.md
  - docs/decisions/0063-the-employee-twin.md
  - packages/server/test/voice.test.ts
supersedes: none
---

**What.** ADR 0063 decision 13 for a voice: no route reads a voice for anyone but its person (the voice routes take no person); a voice never leaves its owner's person scope; a learned voice is never granted; a confirmed one may be granted by the person as any fact, which shares its text and never its use; both are erased with the scope.

**Why.** The card asks the ADR to say whether a grant of a confirmed voice to a manager is an employer reading it. A grant is the person's consent (ADR 0034) to a person; an employer, role or organisation actor has no path.

**Result.** Eve's read, prompt and label answer nothing of Dana's voice in the HTTP, MCP leak and inspector tests.

**Consequence.** Refusing a read declared for evaluation waits for card TW39's `purposes`.
