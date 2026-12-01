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
supersedes: docs/log/2026-12-01-e2-20-finding-presets-not-nested.md
---

**What.** Under the ceiling by decider, strict is not within medium, and neither strict nor medium is within permissive. Only retention breaks the order.

**Why.** Strict's 30-day episodic ttl beside medium's evicting episodic budget changes which items count toward it. A sweep under strict may keep an item medium's evicts, while it also retires items medium keeps. Permissive bounds episodic items in role, team and org the other two leave unbounded.

**Result.** strict against medium widens at retention.person/episodic.ttl only; against permissive, also at role, team and org episodic. With the ceiling's retention, each is within.

**Consequence.** For the lead: "strict is stricter than medium" holds for every decision but a sweep's or a landing's choice of victim. On that one rule the two are incomparable, not reversed. (The verifier's case: medium's sweep retires 1 of 5,001 items, strict's 5,000.) No preset is changed here.
