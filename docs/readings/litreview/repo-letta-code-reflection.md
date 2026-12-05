---
id: repo-letta-code-reflection
title: Letta Code's reflection and dream subagents, the successor to Letta's sleep-time agents
authors: Letta
venue: GitHub repositories, verified 2026-12-05
year: 2026
tier: new
topics: [consolidation, typescript, store, methods]
engram: [twin, plane, H3]
code: https://github.com/letta-ai/letta-code
sources_read: [gh api repos/letta-ai/letta (metadata, root listing of main, archive branch head), letta archive branch letta/groups/sleeptime_multi_agent_v4.py and letta/prompts/system_prompts/sleeptime_v2.py, gh api repos/letta-ai/letta-code (metadata, head commit), src/agent/subagents/builtin/reflection-v2.md, src/cli/subcommands/dream/dream-prompt.md, src/reflection-settings.ts, src/cli/helpers/reflection-launcher.ts (grep)]
---

## Claim
Letta's background memory work has moved from Python sleep-time agents to a TypeScript reflection subagent that edits a git worktree of memory and merges it back, optionally only on explicit approval, which is the review-by-diff shape a governed consolidation pass wants.

## Method
Read on 2026-12-05. `letta-ai/letta` main now holds only a README and policy files (root listing: `.github`, `AGENTS.md`, `AI_POLICY.md`, `CITATION.cff`, `CONTRIBUTING.md`, `LICENSE`, `PRIVACY.md`, `README.md`, `SECURITY.md`, `TERMS.md`); the Python server and its sleep-time agents are on the `archive` branch (`run_sleeptime_agents` ran every n turns). In `letta-ai/letta-code` at `a3255a7ff363343c10700a0848cf4ae84139d57e`, `reflection-v2.md` reads transcripts, puts mistakes and corrections first, then preferences, new facts, contradictions and procedures, resolves contradictions "in favor of the latest evidence", makes at most one skill change per run and commits with a typed message, or no commit when nothing survives; `reflection-settings.ts` defines triggers (`off`, `step-count`, `compaction-event`) and merge modes (`auto`, `explicit`); the launcher runs the reflection in a worktree and merges back with a conflict outcome.

## Key numbers
- letta-code: Apache-2.0, 3,967 stars, last push 2026-12-05 (gh api); letta: Apache-2.0, 25,654 stars, last push 2026-10-18.
- Automatic reflection is off on Windows unless `LETTA_ENABLE_WINDOWS_AUTO_REFLECTION=1` (`src/reflection-settings.ts`).

## What Engram borrows
For TW26: run the consolidation pass against a scratch copy, read its diff, and turn each changed line into a candidate the owner accepts; the trigger vocabulary and the review order as prompt shape (Apache-2.0, port).

## What Engram does differently
Letta's reflection writes memory files directly and merges them; under Engram nothing merges by itself, every change is a governed write with a reason, and "latest evidence wins" is a proposal, never a silent rewrite.

## Risk to our claims
None new; Engram's existing Letta MemFS adapter is unaffected, since it talks to the repository format, not to the retired server.

## Open question
Is the `.af` agent file still maintained now that the server is archived (card TW35 depends on it)?

## Notes
The earlier note `2504.13171-sleep-time-compute.md` covers the research behind sleep-time compute.
