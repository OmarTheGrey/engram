---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-08-tw16-decision-agent-cannot-answer.md
  - docs/decisions/0065-the-employee-twin-reopened.md
  - packages/server/test/ask-person.test.ts
supersedes: none
---

**What.** Card TW16's eighth act an agent cannot finish alone, answering, granting for or declining a colleague's question, was kept by the orchestrating session after the review, against the card's Risks paragraph and the lead's wish of 2026-12-04 that every act be possible over MCP.

**Why.** Under the lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". The question is an outsider's text in front of an agent that may change grants (review finding 1); an answer is the person's word, and a grant shares the person's item.

**Result.** Core refuses these acts to any source but user and to any delegated act; over MCP an agent sees a question, labelled as a colleague's words, but cannot act on it.

**Consequence.** The lead may overturn it.
