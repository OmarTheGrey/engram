---
id: repo-gbrain
title: GBrain, a Markdown brain with typed person pages and an answer that cites and names its gaps
authors: Garry Tan and contributors
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, profile, provenance, typescript]
engram: [twin, govern]
code: https://github.com/garrytan/gbrain
sources_read: [gh api repos/garrytan/gbrain (metadata, LICENSE, head commit), README.md, docs/GBRAIN_RECOMMENDED_SCHEMA.md, src/core/think/prompt.ts, src/core/link-extraction.ts (head and exports), openclaw.plugin.json, listings of src/core and src/core/think]
---

## Claim
A personal knowledge base of plain pages becomes a useful model of the people in it when each page keeps a rewritten current summary above an append-only timeline, types each claim about a person by how it is known, and answers questions only with cited rows and an explicit list of what it does not know.

## Method
Read at head `c880fe22b1d0d6b47925e1b9695d1d14b746bd6f`. A page splits "Compiled Truth" (rewritten: summary, state, open threads) from a "Timeline" that is "Append-only, never rewritten", one dated row per source. A person page has sections such as State, What They Believe (each claim typed `observed`, `self-described` or `inferred`, with a confidence), Communication Style ("only write here from direct observation ... Never generalize from a single data point"), Assessment with a confidence ladder (high at five or more interactions, medium at two to four, low at one or inferred), Relationship and Open Threads. `src/core/think/prompt.ts` (`THINK_SYSTEM_PROMPT_BASE`) gives the model pages, takes and graph context tagged with trust labels (`user_confirmed`, `operator_curated`, `tool_observed`, `agent_written`, `unknown`, `external_untrusted`) and requires a citation per claim, a Conflicts section, no invented data and a JSON output `{answer, citations, gaps}`; `cite-render.ts` recovers citations from prose when the structured field is missing. `link-extraction.ts` (2,450 lines, pure) turns wikilinks and frontmatter into typed edges.

## Key numbers
- MIT ("Copyright (c) 2026 Garry Tan"), 33,912 stars, last push 2026-12-05 (gh api).
- Prerequisites: macOS or Linux with Bun 1.4.4 or later (README); Windows not listed.
- Its README reports a role-scoped permissions result of 0 leaks in 100 (vendor claim, not reproduced; the section was read in passing, not checked against its harness).

## What Engram borrows
The answer contract for TW15 and TW17: cite every claim by item id, return a structured `gaps` list, surface conflicts, and pass the source kind of each item as a trust label (Engram's kinds map almost one to one onto GBrain's labels). The person template as facet data for TW6, with `observed`, `self-described` and `inferred` lining up with Engram's tool, user and model kinds. The summary over append-only timeline as the layout of the profile read.

## What Engram does differently
GBrain is the store and trusts its own pages; Engram keeps the store behind the plane and decides each read as the asker. Running GBrain beside Engram would be a second, ungoverned copy of the person, so only prompts and data are taken.

## Risk to our claims
A twin that names its gaps reveals that a gap exists; the gaps list must be computed from what the asker may read, or it becomes a side channel against ADR 0063's single refusal.

## Open question
Should a gap be phrased as "not shared with you or not known" in every case, to keep the refusal indistinguishable?

## Notes
GBrain's own timeline grammar uses a dash between source and summary; Engram's prose rule forbids that character, which matters only if the grammar is copied into docs.
