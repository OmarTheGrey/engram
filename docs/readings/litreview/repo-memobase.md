---
id: repo-memobase
title: Memobase, a user-profile memory with a topic schema, an APPEND, UPDATE, ABORT merge and an event timeline
authors: memodb-io
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, store, profile]
engram: [twin, plane]
code: https://github.com/memodb-io/memobase
sources_read: [gh api repos/memodb-io/memobase (metadata, LICENSE, README, tree), src/server/api/memobase_server/prompts/user_profile_topics.py, src/server/api/memobase_server/prompts/merge_profile.py]
---

## Claim
For personalisation, a structured per-user profile under a designer-chosen topic schema, plus a timeline of events, serves most needs at low latency and cost, without agents in the write path.

## Method
Inserted chats ("blobs") wait in a per-user buffer that is flushed into memory when it reaches about 1024 tokens, after about an hour idle, or on `flush()`. A flush extracts entries under topics and sub-topics; the default schema has eight topics: basic_info, contact_info, education, demographics, work (company, title, working_industry, previous_projects, work_skills), interest, psychological (personality, values, beliefs, motivations, goals) and life_event. For each new fact a merge prompt makes the model output APPEND, UPDATE with the rewritten memo, or ABORT when the fact adds nothing or does not fit the topic description. Events with "event gists" answer time questions. `profile()` returns entries with topic, sub_topic and content; `context(max_token_size, prefer_topics)` packs them into a prompt.

## Key numbers
- Buffer flush at about 1024 tokens or about 1 hour idle (README).
- Model calls per flush reduced from about 3 to 10 to a fixed 3 in 0.0.40, with token cost down about 40 to 50 percent (README).
- Online profile read under 100 ms (README claim).
- 2,964 stars, last push 2026-01-11, Apache-2.0 (gh api, 2026-12-05).
- LoCoMo results: linked, not read.

## What Engram borrows
The topic and sub-topic schema as data for twin profile facets, and the three-action merge as the format in which a proposing model hands a fact to the plane, which then decides through supersession and owner acceptance (docs/research/twin/03-open-source.md, TWOS-1 and TWOS-2). Port mode, Apache-2.0, recorded in `docs/absorbed.md` when taken.

## What Engram does differently
In Memobase the model's UPDATE rewrites the memo in place; the older value is gone and no reason is kept. In Engram an UPDATE becomes a new version with lineage, the old one closed by its validity window, and a logged decision.

## Risk to our claims
Memobase's argument is that a profile is enough and cheap. If an employee twin built from facets and hits is no better than a Memobase-style profile for colleagues' questions, the plane's value is governance alone, which is the claim Engram should make anyway.

## Open question
Which sub-topics should be forbidden for an employee twin by default (contact_info, demographics, psychological), and should the twin profile policy refuse them at the write gate?

## Notes
Already in `docs/research/absorb/14-competitors.md` and `01-stores.md` (skip as a store adapter; npm client stale). The project's news now points to a successor product, Acontext. The schema also exists in Chinese (`zh_user_profile_topics.py`). Licence Apache-2.0 at commit 358c16bb.
