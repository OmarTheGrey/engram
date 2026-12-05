---
id: repo-twin-me-up
title: Twin Me Up, a local work twin of ratified guidance, granted authority and held-out decision tests
authors: GitDakky
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, governance, evaluation]
engram: [twin, govern, H4]
code: https://github.com/GitDakky/twin-me-up
sources_read: [gh api repos/GitDakky/twin-me-up (metadata, LICENSE, README, tree), docs/research.md (opening sections)]
---

## Claim
A useful "work twin" is not a personality clone but three answers any agent can ask for: how the person wants this kind of work done, whether an action is allowed, and what was just learned; and its value must be shown on held-out decisions against simple baselines.

## Method
A local Python service with SQLite stores guidance the person has confirmed (criteria, exceptions, red lines), briefed to agents at the start of work. Authority is explicit grants scoped to a workflow and named actions with optional expiry; anything not granted returns `ask`; actions in a reserved `twin.` namespace can never be granted to anyone. Agents propose lessons from the person's decisions and corrections; only the person confirms, revises, rejects or retires them, and each keeps its origin and history. Pre-action hooks for Hermes, Claude Code and pi block or escalate ungranted tool calls and fail closed. Exposure is one MCP server, a pi extension, a CLI bridge and function-calling schemas. Evaluation freezes held-out decisions and tests the twin against a generic assistant and a rules-only baseline, reporting sample-size warnings. The README lists a tamper-evident audit log, portable export and erasure of everything derived from a record.

## Key numbers
- 2 stars, created 2026-10-14, last push 2026-11-25, Apache-2.0 (gh api, 2026-12-05).
- Thirteen agent systems documented, ten "verified live" (README claim).
- Evaluation results: none stated in the sources read.

## What Engram borrows
The fidelity design for work knowledge: freeze a set of the person's real decisions, hold them out, and compare twin, generic assistant and rules-only baseline (docs/research/twin/03-open-source.md, TWOS-5). The reserved namespace that can never be granted is a clean rule for the twin's own control operations (grant changes, erasure) in the MCP profile. The project's framing, guidance and authority rather than a chatbot of the person, is the defensible claim for an employee twin.

## What Engram does differently
twin-me-up governs what agents may do; Engram governs what memory may be written and read, by scope and grant, with a reason per decision. The two meet at the hooks, which Engram already ships for Claude Code and pi.

## Risk to our claims
Its research page argues that the evidence does not support twins that reproduce a person. An Engram twin marketed as answering "as the employee" invites the same critique; claims should stay at "answers from what the employee recorded and granted".

## Open question
How many held-out decisions per person does a fidelity comparison need before the difference from a rules-only baseline is distinguishable from noise?

## Notes
Too young to depend on. Its research page quotes figures from the 1,000-people paper; use note 2411.10109 for those, not this page. Its README says Windows is untested. LICENSE Apache-2.0 at commit 7d1113c3.
