---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0063-the-employee-twin.md
  - docs/decisions/0005-bi-temporal-validity.md
supersedes: none
---

**What.** Two claims in card TW7's first ADR amendments proved false in review. ADR 0063's said decision 5 is unchanged, while the keyed write let a person's correction of a guess stand as her statement without card TW8, and let a guess with a full stop pass as a correction. ADR 0005's said nothing else closes a fact without a person's act, while a plain agent write on the same id can.

**Why.** Each was written about the keyed write's own path, and stated as if it were the plane's.

**Result.** Both amendments rewritten: ADR 0063's states decision 5 widened, with the restated-guess rule and the record of the guess corrected; ADR 0005's states that the keyed write never ends a fact without its owner's act, and that a plain write by an agent can unless the trust options are on.

**Consequence.** `docs/log/2026-12-05-tw7-finding-agent-plain-write.md`.
