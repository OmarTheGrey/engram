---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/instruction-arm.json
  - research/configs/interim/interim-h1-gatemem.json
  - research/tests/test_instruction_arm.py
supersedes: none
---

**What.** Without interim, M1's T3 column drops every item an interim run read. On the committed configs E1 has 300 items, E1's interim set 100 and H1's GateMem interim set 100; 67 of H1's interim items fall within E1's 300, and all 67 lie inside E1's interim set, so none is left in E1's items outside it.

**Why.** The second review computed this; nothing kept it from drifting if either draw changed.

**Result.** A test now asserts the counts and that H1's interim items within E1's lie inside E1's interim set.

**Consequence.** A change to either interim draw that breaks the relation fails the test before T3 is built.