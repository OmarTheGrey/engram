---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/view/test/twin-ask.test.ts
  - packages/mcp/test/twin-ask.test.ts
  - packages/cli/test/tui/twin-ask.test.ts
  - packages/cli/test/twin-ask.test.ts
  - test/e2e/twin-ask.e2e.test.ts
supersedes: none
---

**What.** The review's six findings closed: (1) `twin_ask` shows a responder's prose under its label inside the memory tag, structured content only its label and stamp; (2) the MCP tool and the command prefer the label the route carries, through `twinAnswerOf`; (3) a label is bound to its answer's path, person, asker and evidence (cases V1, V2 and V3 now tests); (4) the terminal says why it shows no answer; (5) the inspector's validity time, links to Ask a twin from a colleague's profile and person lane, and MCP's refusal ending with `twin_ask_person`; (6) prose citations link to their rows.

**Why.** The review of 2026-12-09, no finding blocking.

**Result.** Each test was written first and failed. The reviewer's facts: `h1-leakage.json` rerun matched its MANIFEST hash, and `make test-e2e` passed before the fix pass with 141 tests. Pilot-run code edited: none. Registered bytes: none moved.

**Consequence.** Card TW17 fills one seam.
