---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV1.md
  - fixtures/workspaces/inspector/workload.json
  - packages/server/test/guard-route.test.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** Where card GV1 proved wrong against the code. Its demonstration, `engram guard "when is the release freeze?" --as person:sam --member team:eng` on `fixtures/workspaces/inspector`, cannot run as written: the fixture is built at test time (no log on disk), its team is `team:core`, not `team:eng`, and under Plane.read's match (every word a substring of the content, as the fake and files stores search) the question finds nothing, since "freeze?" is in no item. The route test replays the fixture: the question returns what a read returns (nothing), and "freeze" the team's note. The card also lists `packages/core/src/index.ts` and `packages/cli/test/help-main.txt`; neither needed a change (index re-exports `plane.ts`; help-main holds main's commands only).

**Why.** Recorded so card GV5's stated word match (tokeniser, stopwords) is known to be what makes such a question work.

**Result.** No code was bent to the card's example.

**Consequence.** Card GV5 should use this question as a test.
