---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/test/twin-answer.test.ts
supersedes: none
---

**What.** The line `rule:` this card adds to an answer in words was put at its end. `twin_answer` ends with the text to give a colleague exactly, so the colleague would have been given a rule id with it. The review found it.

**Why.** The line was written for short answers, and its test read one.

**Result.** The rule is in the plane's first line, as `twin_hold` has it; wherever the line is added it is the second, never the last, so `memory_write`'s comes before `next:`. Tests hold that `twin_answer`'s text and `twin_voice_label`'s draft end the answer.

**Consequence.** Nothing is put after a `next:` line or a text to pass on.
