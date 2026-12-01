---
date: 2026-12-01
author: claude-agent
type: change
card: PC2
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/config.ts
  - packages/bench/src/gatemem/judge.ts
  - packages/bench/src/longmemeval/judge.ts
  - packages/runner/test/pc2-judge.test.ts
  - "make test-one T=packages/runner/test/pc2-judge.test.ts"
supersedes: none
---

**What.** A runner config's `judge.temperature` may be null, and then GateMem's and LongMemEval's judge requests carry no `temperature`. Absent, it is 0 as before.

**Why.** The lead's answer of 2026-12-01, "Terra, no temperature": none of the judge's endpoints lists `temperature`, and a pin refuses a parameter the endpoint does not hold.

**Result.** The bench's `JudgeSettings.temperature` is optional and both `judgeRequest` functions omit it when absent. The registered configs parse to temperature 0, and their requests and cache keys do not change. "Tests 7 passed (7)" in the new test file. Mutations killed: an unconditional temperature in GateMem's request, and `builtinLiveModels` without the custom models.

**Consequence.** A pilot judge config writes `"temperature": null` for Terra.
