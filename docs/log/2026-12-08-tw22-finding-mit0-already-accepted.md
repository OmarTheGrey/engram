---
date: 2026-12-08
author: claude-agent
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/conventions/absorption.md
  - scripts/check-absorbed.ts
  - scripts/test/check-absorbed.test.ts
supersedes: none
---

**What.** Step 3 of card TW22, writing MIT-0 into the absorption convention and its check, was already done on main.

**Why.** The card was written on `88269a5f`; since then the convention's permissive list names MIT-0, and `scripts/check-absorbed.ts` accepts it with a test naming ADR 0063.

**Result.** No change to either file. postal-mime's `LICENSE.txt` at 4.2.1 is the MIT No Attribution text, its `package.json` says `MIT-0`, and its `docs/deps.md` row says so.

**Consequence.** Nothing.
