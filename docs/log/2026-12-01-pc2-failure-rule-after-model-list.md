---
date: 2026-12-01
author: claude-agent
type: failure
card: PC2
chapter: limitations
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints/2026-12-01/models.json
  - "git log --oneline --reverse 1be9de71^..6cbbd474"
supersedes: none
---

**What.** The free-endpoint rule was committed (1be9de71) after OpenRouter's model list had been read, though before any per-model endpoint list (6cbbd474).

**Why.** The card fixes the rule before the listing is read. The model list was opened first to see whether free models and Muse Spark were listed at all, which is part of that listing.

**Result.** Three criteria were written after seeing the model list: text in and text only out (two free Lyria models return audio), no `openrouter/` router id (`openrouter/free`), and Muse Spark as a numbered release (not a contributor tier, not Muse Spark Open). None selects among runnable models; the selecting criteria (seed, tools, context, the order of three) are the card's own and were fixed before the endpoint lists, which decide seed per endpoint.

**Consequence.** Disclosed here; the rule's `fixed` field names this entry.
