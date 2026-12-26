---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV24
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV24.md
  - docs/design/govern-console.md
  - docs/tasks/GV24b.md
  - docs/tasks/GV24c.md
  - docs/tasks/GV24d.md
supersedes: none
---

**What.** Card GV24 is widened from three pages to a web application, on the lead's words of 2026-12-25: "make sure the govern console is a comprehensive web app with proper non slop design and professional styling and has everything gover ndoes or oversees accessible and has many dashboards to clarify operations and provide observability as much as possible".

**Why.** Too large for one pull request, so it is split by what each part needs: GV24 the shell, the design system and six pages; GV24b the pages existing routes serve; GV24c those needing one new operator's route; GV24d audit, erasure and delegation.

**Result.** The gap matrix in docs/design/govern-console.md lists every capability with its route, MCP tool and page or card.

**Consequence.** The browser policy editor stays cut (ADR 0073, decision 21).
