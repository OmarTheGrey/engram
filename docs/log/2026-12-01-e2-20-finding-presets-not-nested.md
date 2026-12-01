---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.20
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/policy/cases.test.ts
  - "node packages/cli/src/main.ts policy diff --policy medium --candidate strict"
supersedes: none
---

**What.** Under the ceiling by decider, strict is not within medium, and neither strict nor medium is within permissive. The write gates, read filters, promotion and options are nested; only retention breaks the order.

**Why.** Strict's 30-day episodic ttl beside medium's evicting episodic budget changes which items count toward it. A sweep under strict may keep an item medium's sweep evicts. Permissive bounds episodic items in role, team and org that the other two leave unbounded once written under an earlier policy.

**Result.** strict against medium widens at retention.person/episodic.ttl only. medium and strict against permissive widen at that ttl and at role, team and org episodic. With the ceiling's retention swapped in, each is within (unit test "with the same retention").

**Consequence.** For the lead: "strict is stricter than medium" holds for every decision but a sweep's choice of victim. No preset is changed here.
