---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/src/resources.ts
supersedes: none
---

**What.** The agent profile sends instructions built from its listed tools (under 2,500 characters) and serves engram://context, engram://policy and engram://item/{id} from one registry of resources, templates and prompts; the c7 profile sends neither.

**Why.** A harness that puts the server's instructions in front of its model gets the operating manual; card E8.19 needs a clean place for its skill resource and prompts.

**Result.** Tested: no unlisted tool named at any toolset, sizes 1,908 and 1,670 characters, each resource read.

**Consequence.** extraRegistry is card E8.19's entry point.
