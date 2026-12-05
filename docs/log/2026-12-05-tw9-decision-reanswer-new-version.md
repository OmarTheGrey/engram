---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/test/unit/twin/interview.test.ts
supersedes: none
---

**What.** A re-answer replaces the writer's own earlier answer of that facet and key by a new version of the same item; a person's answer never rewrites the twin's guess, nor a guess the person's answer; the new version carries no grants.

**Why.** The brief asked for the simple, correct thing before card TW7. Rewriting a guess with the person's words would leave model content in the item's history, which refuses a grant for good (ADR 0021, D4). A grant was consent to the earlier words.

**Result.** Core's `replaceTarget` picks the item from the profile read: same kind, same status, the person's own scope. The answer is written fresh, `grants: []`, `version + 1`. Tested for user, model and held answers.

**Consequence.** Card TW7 makes keyed supersession a rule in core and replaces `replaceTarget` (backlog row).
