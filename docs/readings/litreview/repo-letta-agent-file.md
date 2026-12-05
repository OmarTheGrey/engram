---
id: repo-letta-agent-file
title: Letta's Agent File (.af) and memory blocks as a portable twin substrate
authors: Letta
venue: GitHub repository and Letta docs, verified 2026-12-05
year: 2026
tier: new
topics: [twin, store, import]
engram: [twin, plane]
code: https://github.com/letta-ai/agent-file
sources_read: [gh api repos/letta-ai/agent-file (metadata, LICENSE, README), gh api repos/letta-ai/letta (metadata, LICENSE), https://docs.letta.com/guides/agents/memory-blocks, https://docs.letta.com/guides/agents/architectures/sleeptime]
---

## Claim
A stateful agent, including its editable memory of the user (`human`) and of itself (`persona`), can be serialised into one open file and moved between servers, which makes Letta's memory blocks a portable unit for a person's profile.

## Method
Memory blocks are always-in-context sections with `label`, `description` (which tells the agent how to read and write the block), `value`, `limit` in characters and `read_only`; `human` and `persona` are conventional labels with default descriptions; a block can be attached to several agents, and the docs warn that concurrent writes are last-write-wins and recommend read-only blocks for shared content. Background memory work is now "dreaming" by subagents over a git-backed MemFS, set with `/sleeptime`. An `.af` file holds model configuration, message history (with an `in_context` flag), system prompt, memory blocks, tool rules, environment variables and tools with source and schema; archival passages are not supported; secrets are exported as null; the schema is a Pydantic model in the Letta repository. Import and export run through the REST API, Python and TypeScript SDKs.

## Key numbers
- agent-file: 1,219 stars, last push 2026-10-13, Apache-2.0; letta: 25,652 stars, last push 2026-10-18, Apache-2.0 (gh api, 2026-12-05).
- Memory block size is set per block by `limit` (characters); no default value stated on the page read.

## What Engram borrows
A mapping from an employee's granted profile facets to a `human` block and back, so `engram export` can write and `engram import` can read `.af` memory blocks through the write gate as import-sourced candidates (docs/research/twin/03-open-source.md, TWOS-7). The `read_only` flag and the `description` field are useful in the rendering: a twin block shown to a colleague's Letta agent is read-only and says whose it is.

## What Engram does differently
A block has no owner, grants, provenance or validity window; whoever holds the agent edits it, and the last write wins. Engram's Letta adapter already stores items in MemFS behind the plane; the `.af` mapping must drop anything it cannot carry and never import grants.

## Risk to our claims
If users expect "export my twin" to produce a working agent, a memory-only `.af` (no tools, no messages) may disappoint; the export must say what it leaves out.

## Open question
Should the twin's voice profile travel as the `persona` block of an exported agent, or would that let a third party speak as the employee outside any grant?

## Notes
The `.af` roadmap lists MCP configuration, archival passages, data sources, schema migrations, multi-agent files and framework converters as not yet done. The sleep-time research is note 2504.13171. Engram's adapter is `packages/adapters/src/letta`.

Related notes: `2310.08560-memgpt.md` (the MemGPT paper, from which Letta grew; it does not cover Agent File).
