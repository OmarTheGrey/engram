---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - fixtures/dogfood/knowledge/org-from-tool.json
  - fixtures/dogfood/knowledge/promotion-by-writer.json
supersedes: none
---

**What.** Before this card, the dogfood report found two of the seven seeded Knowledge violations: the candidate read before its approval and the read outside its validity window. It found none of the five landing seeds (a tool's and a model's output in org, a writer approving her own candidate, a team write landing active, an episodic record in the team).

**Why.** The report was built for the twin profile, where the rules that matter are reads and grants; it judged no write's source or class and no promotion's reviewer.

**Result.** Measured with the unchanged `dogfoodReport` over the committed fixture logs: `{read: 1, total: 1}` for the two read seeds and `{read: 0, grant_change: 0, total: 0}` for the five others; after the change each gives its rule once.

**Consequence.** Provenance for org and review for promotion are now judged; the fix is the oracle addition and the report option.
