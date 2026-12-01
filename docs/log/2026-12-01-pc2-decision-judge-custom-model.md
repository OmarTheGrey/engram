---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/model/custom-models.json
  - packages/runner/src/model/custom.ts
  - packages/runner/test/pc2-judge.test.ts
  - "make test-one T=packages/runner/test/pc2-judge.test.ts"
supersedes: none
---

**What.** The judge reaches pi-ai through a custom model entry: `builtinLiveModels` resolves `openrouter/openai/gpt-6.1-terra`, which pi-ai 1.3.0's catalogue lacks, as a copy of the catalogue's `openai/gpt-5.4` with Terra's id, name, list price (1 and 5 dollars per million), limits and thinking levels. A catalogue entry of the same id wins.

**Why.** The coordinator's fix pass, on the lead's answers of 2026-12-01. Copying a template on the same provider and the seeded `openai-completions` API makes pi-ai build the request as for GPT-5.4. A pi-ai upgrade was the alternative, and it would move every model's catalogue price.

**Result.** The ledger meters the judge at its pinned endpoint's price, so its ratio is 1.0 and 1.0. A request to the live endpoint is not checked offline.

**Consequence.** PC5's first judge call is the first live check of the copied request shape.
