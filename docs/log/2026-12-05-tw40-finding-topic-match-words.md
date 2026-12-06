---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/consent.ts
  - packages/cli/src/registry.ts
  - packages/mcp/src/agent/tools.ts
  - packages/ui/src/Consent.tsx
  - README.md
supersedes: none
---

**What.** The review's F7: no declare surface said that a topic matches whole words only, and the README said both surfaces did.

**Why.** ADR 0052's decision 3: plurals, other forms and paraphrase get through, so a person who trusts a topic may be recorded.

**Result.** One line, `TOPIC_MATCH_NOTE` in `@engram/view`, on the CLI's help and list, the terminal consent screen and the inspector's form; the MCP declare description says "whole words: plurals and paraphrase get through" within the twin budget. The server instructions' consent line, shortened at first, was removed: after card TW9 the instructions measured 2,588 of 2,500 characters. The README sentence now names the surfaces that say it.

**Consequence.** Closed.
