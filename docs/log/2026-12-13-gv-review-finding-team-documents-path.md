---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ingest/src/readers/slack.ts
  - packages/core/src/ingest.ts
  - packages/pi-package/profiles/knowledge.yaml
  - docs/tasks/GV37.md
supersedes: none
---

**What.** Filling a team's memory cannot reuse the person's ingest stage; it needs a document path of its own.

**Why.** ADR 0073 decision 17 asked for Markdown, Confluence and Slack channel exports read into a team scope, building on card TW22's readers.

**Result.** The ingest stage admits only the person's own typed prompts (core's authorship rule, ADR 0063 decision 4), and the Slack reader finds a message the person's only when its author is one of the person's ids (`slack.ts`). Loosening that rule would weaken the Twin's guarantee. Card GV37 adds a document mode that writes `document` candidates into team scopes only, which the knowledge profile admits with review (`knowledge.yaml`).

**Consequence.** The person's stage and its tests stay byte for byte.
