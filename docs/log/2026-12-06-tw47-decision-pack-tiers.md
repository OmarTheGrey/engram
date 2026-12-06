---
date: 2026-12-06
author: claude-agent
type: decision
card: TW47
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/identifiers.ts
  - docs/decisions/0039-content-guards-at-the-write-gate.md
supersedes: none
---

**What.** Five packs are taken, each by its check digit only: CPF, the Chinese resident identity number and the NRIC or FIN block; the SIN and Aadhaar hold for review.

**Why.** One check digit over a plain digit run passes for about one random number in ten, so a deny would refuse ordinary numbers; two check digits, or a check letter over a real birth date, rarely pass by chance. Format-only rows and MyKad have no check and are not taken. Luhn and IBAN stay the guard's own.

**Result.** The CPF row matches the punctuated form only, as a Brazilian mobile number is also eleven digits. The review bounded three rows against letters and neighbouring digit groups. A compact timestamp such as 202612061530 still passes Verhoeff one time in ten and is held for review: a stated limit.

**Consequence.** A further pack is added only with a validator.
