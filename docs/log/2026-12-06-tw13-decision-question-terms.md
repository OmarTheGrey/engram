---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin.ts
supersedes: none
---

**What.** An ask matches its question by its words: punctuation dropped, lower case, and sixty-three English stop words left out unless nothing else remains (`questionTerms`, `QUESTION_STOP_WORDS`); a question with no letters or digits, or over 2,000 characters, is refused before the log is touched.

**Why.** A read's text is matched term by term, any term on the plane's side and every term in the fake and files stores' search, so "What is the deploy routine?" would match "what" everywhere on one side and nothing on the other. Passing the raw question was the alternative.

**Result.** "deploy routine" is what the read sees; the question itself is never recorded (the event's reason is counts only).

**Consequence.** Card TW17 may send keywords or a sentence alike. A language other than English keeps its stop words, which only widens what matches.
