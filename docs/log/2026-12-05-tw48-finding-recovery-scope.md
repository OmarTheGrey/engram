---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-tools.ts
  - packages/model/test/local-llama.test.ts
supersedes: none
---

**What.** The first build's `recoverToolCalls` took too much as a call: any whole reply that was a bare `{"name","arguments"}` object naming a declared tool, and an unterminated `<tool_call>`.

**Why.** Found by the review: a model that echoed a planted memory item as its whole reply would have made that call.

**Result.** Recovery is gone. A call is only what the tool-turn grammar's call branches produce, whole: tagged blocks each closed by its tag, or one bare object as the whole reply. A call whose text repeats, up to white space, a user's words or a tool's result (and every string inside a JSON result) is an echo, malformed. The probe is a test: a planted item echoed verbatim, bare or tagged, makes no call.

**Consequence.** No text is ever turned into a call.
