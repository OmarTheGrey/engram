---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/rv6-endpoints.test.ts
  - research/configs/pilot-h4-qwen3-5-9b.json
supersedes: none
---

**What.** The first H4 member configs, named after slots such as `qwen3.5-9b`, failed the runner's schema.

**Why.** A config's `name` must match `^[a-z0-9][a-z0-9-]*$`; a dot is refused (ZodError in `rv6-endpoints.test.ts`, four configs).

**Result.** The four slots were renamed without dots and the roster and configs regenerated; the files pass.

**Consequence.** Slot names follow the config name rule.
