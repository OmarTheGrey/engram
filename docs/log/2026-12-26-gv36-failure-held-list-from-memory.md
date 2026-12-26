---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/out.ts
  - packages/gateway/test/out.test.ts
  - scripts/test/gateway-joined.test.ts
supersedes: none
---

**What.** The list of texts the gateway holds back while the upstream's key may be split in them was wrong both ways: a key in pieces passed in `reasoning_text`, and a web citation lost its address and title.

**Why.** It was written from memory, as names at any depth. Pi's client joins `reasoning_text`; the openai library overwrites a citation, whose words are also called `content`, and pi keeps an encrypted reasoning entry whole.

**Result.** The list is exact paths now. One test takes the openai library's side by running it, another takes pi's from its installed source. The AI SDK has no chat-completions client in this repository.

**Consequence.** A client neither of the two resembles may join a text the list does not hold, and a split key would reach it; the README says so. A new version of either client fails the test when it joins something new.
