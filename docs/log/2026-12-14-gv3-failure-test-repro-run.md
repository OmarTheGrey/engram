---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/reproduce.py
  - fixtures/mutants/I4-rebuild-skips-first.json
  - research/scripts/h2_cedar_properties.py
supersedes: none
---

**What.** Three things stopped `make test-repro`. After 27 rows it crashed decoding the leakage script's output as cp1252 (`reproduce.py` reads it as text in the console's code page); the rest were rerun row by row with `PYTHONUTF8=1`, the leakage row then reproducing. The gate mutation audit refused its rebuild mutant, whose find string named the loop this card replaced. The Cedar properties row could not fetch cvc5: a certificate failure on this machine, exit 4.

**Why.** A Windows code page; a frozen mutant pinned to replaced code; the machine's network.

**Result.** The mutant was rewritten against the batched replay and its row rerun; the decode and the certificate are this machine's, not this card's.

**Consequence.** `reproduce.py` could read its scripts' output as UTF-8; left to a card of its own.
