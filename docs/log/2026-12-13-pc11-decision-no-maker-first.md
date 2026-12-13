---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - packages/runner/test/rv6-endpoints.test.ts
  - docs/research/preregistration.md
supersedes: docs/log/2026-12-13-pc11-decision-amended-pinning-rule.md
---

**What.** The amended pinning rule `cheapest-8bit` no longer prefers the maker's own endpoint.

**Why.** The lead's rule did not state it; the first build carried it over from the registered rule.

**Result.** No pin changes: no maker's endpoint is in an 8-bit pool on 2026-12-13 (Alibaba's Qwen4 endpoint states no quantisation), and Terra's cheapest qualifying endpoint, `openai/flex`, is OpenAI's anyway. The test's rule and its synthetic case now hold a maker's dear endpoint losing.

**Consequence.** None for the pins.
