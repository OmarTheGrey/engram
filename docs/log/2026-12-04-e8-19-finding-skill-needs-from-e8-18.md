---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/skill/engram/SKILL.md
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** The skill's draft names the agent profile's tools as E8.18's branch lists them on 2026-12-04, and relies on three things it should keep: `memory_context` stating the authority (delegated or model), `memory_write` taking `ref` and `supersedes`, and a `plan:` and `confirm:` pair for irreversible acts.

**Why.** The skill is drafted against E8.18's brief while E8.18 is built.

**Result.** Every tool name in the draft is one E8.18's branch defines; the loops' arguments follow its brief.

**Consequence.** Phase B checks every name and argument against the merged profile with the executable examples, and reports any gap to E8.18 as a finding.
