---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/skill.ts
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/skill-registry.test.ts
supersedes: none
---

**What.** The agent profile serves the skill itself: `engram://skill`, `engram://skill/{file}` and six prompts, merged into ADR 0060's registry ahead of any extra registry, each prompt listed only when every tool it names is listed; one instructions line names the resource.

**Why.** A harness that reads no skill folder still reaches the skill through the server, and a session trimmed by `--toolsets` is never told to call a tool it lacks.

**Result.** A trimmed session (`--toolsets audit`) lists four prompts; a path outside the references is refused; the c7 profile declares no resources and no prompts, its bytes unchanged; the E8.18 resource-list test now names the two new entries on purpose.

**Consequence.** ADR 0061 decision 12.
