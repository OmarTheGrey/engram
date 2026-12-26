---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/pi-package/test/unit/guard.test.ts
  - packages/ai-sdk/test/middleware.test.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** Under the Govern profile the prompts "why?", "do it", "and then?" and a thumbs-up each put up to ten unrelated memories in the model's prompt, marked complete. The middleware did the same over a server on the text index.

**Why.** The first fix pass put the profile's guard on the index. The index answered a question with no indexed word with everything in reach, a rule card GV5 chose for questions an agent words itself. No test used a prompt without a content word; the second review did. It ignored the fetch limit and the deadline too: 1,672 rows for 1,666 items.

**Result.** Tests in core, a pi session and the middleware failed first, then passed; MCP's came with the fix. Such a prompt now reads the same rows over 4 items and over 60.

**Consequence.** A guard that runs unasked is tested on the prompts people really type.
