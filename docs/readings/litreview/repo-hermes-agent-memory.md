---
id: repo-hermes-agent-memory
title: Hermes Agent's bounded user profile (USER.md), write approval and memory-provider plugins
authors: Nous Research
venue: GitHub repository and Hermes docs, verified 2026-12-05
year: 2026
tier: new
topics: [twin, store, profile]
engram: [twin, plane]
code: https://github.com/NousResearch/hermes-agent
sources_read: [gh api repos/NousResearch/hermes-agent (metadata, LICENSE, README grep), https://hermes-agent.nousresearch.com/docs/user-guide/features/memory]
---

## Claim
A personal agent runtime can keep a persistent model of its user in a small, bounded, human-readable file loaded at session start, with writes that can be held for the user's approval and an optional external memory provider beside it.

## Method
Two files live in `~/.hermes/memories/`: `MEMORY.md` for the agent's own notes and `USER.md` for the user profile (preferences, communication style, expectations). Both are loaded into the system prompt as a snapshot frozen for the session; mid-session changes are saved at once but seen next session. A `memory` tool has add, patch and remove (matching by unique substring) with a target of memory or user, and no read action. A write over the limit returns an error and the agent must consolidate; exact duplicates are rejected; entries are scanned for injection and exfiltration patterns and invisible Unicode. `write_approval: true` holds saves for `/memory pending`, `/memory approve`, `/memory reject`. External providers (Honcho, Hindsight, Supermemory, Mem0, OpenViking, Holographic) install as plugins and run alongside the built-in files. The README advertises Honcho "dialectic user modeling" and an importer for OpenClaw's `MEMORY.md` and `USER.md`.

## Key numbers
- `MEMORY.md` limit 2,200 characters (about 800 tokens); `USER.md` limit 1,375 characters (about 500 tokens) (memory docs page).
- 268,415 stars, last push 2026-12-05, MIT (gh api, 2026-12-05).

## What Engram borrows
Engram as a Hermes memory provider, so the runtime's user-profile writes become governed person-scope items with decisions and grants (docs/research/twin/03-open-source.md, TWOS-8). The hard character budget for the always-loaded profile is a good rule for the twin's profile card (TWOS-1): over budget is an error that forces consolidation, never a silent drop.

## What Engram does differently
Hermes's approval is a per-install switch over a single user's file; Engram decides each write by policy, logs a reason, and separates the person scope from role and team scopes that other people may read.

## Risk to our claims
Hermes and OpenClaw users already have a persistent user model in a file they can read and edit. Engram's twin must not be heavier to use than a 1,375-character file for the common case, or the governed version loses on convenience.

## Open question
Can the provider plugin interface carry an actor identity and a source kind per write, or would every Hermes write arrive as one model-sourced actor, losing the trust distinctions invariant eight depends on?

## Notes
The provider plugin API itself was not read, only the memory docs page; placement of a Python plugin outside research/ needs an ADR. LICENSE: MIT, "Copyright (c) 2025 Nous Research", at commit 7a23b588.
