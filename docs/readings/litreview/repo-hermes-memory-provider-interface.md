---
id: repo-hermes-memory-provider-interface
title: Hermes Agent's MemoryProvider interface, read for an Engram provider plugin
authors: Nous Research and contributors
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, integration, store, profile]
engram: [twin, plane]
code: https://github.com/NousResearch/hermes-agent
sources_read: [gh api repos/NousResearch/hermes-agent (metadata, LICENSE, head commit), README.md (grep), agent/memory_provider.py (whole), agent/memory_caller_scope.py (head), plugin-catalog/mem0.yaml, plugin-catalog/honcho.yaml, plugin-catalog/supermemory.yaml, mem0ai/mem0 at 43849c6e integrations/hermes-plugin-mem0/__init__.py and plugin.yaml]
---

## Claim
Hermes Agent's external memory is one abstract class with a small set of required methods and optional hooks, and it passes, per turn, who wrote the turn; an Engram provider can therefore put every Hermes memory write through the plane's gate without changing Hermes.

## Method
Read `agent/memory_provider.py` at head `3de79b08f6d5b25f88e9c42b6895f40d4f34f43e`. `class MemoryProvider(ABC)` requires `name`, `is_available()` (configuration only, no network), `initialize(session_id, **kwargs)` (kwargs include `hermes_home`, `platform`, `agent_context` of primary, subagent, cron or flush, `agent_identity`, `user_id`) and `get_tool_schemas()`. Per turn it offers `system_prompt_block`, `prefetch` and `queue_prefetch`, `sync_turn(user_content, assistant_content, session_id, messages, turn_author)` with `turn_author` `{id, name, is_bot}`, `handle_tool_call`, `shutdown`; optional hooks include `on_memory_write(action, target, content, metadata)`, which mirrors the built-in `MEMORY.md` and `USER.md` writes (add, replace, remove), and `on_pre_compress`. A plugin's `register(ctx)` calls `ctx.register_memory_provider(...)`; one external provider is active at a time; a multiplexed gateway refuses a caller that names no profile (`agent/memory_caller_scope.py`). Mem0's provider (504 lines) is the template: a backend client, a circuit breaker, background prefetch, four tools.

## Key numbers
- MIT ("Copyright (c) 2025 Nous Research"), 268,432 stars, last push 2026-12-05 (gh api).
- README: native Windows runs "without WSL"; one gateway serves Telegram, Discord, Slack, WhatsApp, Signal and the CLI.

## What Engram borrows
A provider (`hermes-plugin-engram`) that reaches `engram serve` with a key of source `model`: `engram_remember`, `engram_recall`, `engram_explain` and `engram_forget` tools that return the plane's decision and reason; `on_memory_write` mirroring `USER.md` writes as person-scope candidates, with replace and remove as supersede and retire proposals; writes skipped outside the primary context; `turn_author` kept as provenance only, since the key fixes the actor (proposal TW55 in `docs/research/twin/07-integration-reopened.md`; earlier TWOS-8).

## What Engram does differently
Hermes's providers store and recall; Engram decides, records a reason and refuses a write that the policy forbids, and the provider shows that refusal instead of a silent success.

## Risk to our claims
Hermes keeps its own `USER.md` beside any provider, so an erasure in Engram does not erase it; how Hermes loads `USER.md` when a provider is selected was not read.

## Open question
Can a provider's `system_prompt_block` replace `USER.md` in the prompt, so the plane's profile is the only profile Hermes shows its model?

## Notes
Python outside `research/` needs a placement decision (AGENTS.md workspace split). The zero-code route is to add `engram mcp` to Hermes as an MCP server, which loses prefetch and the `USER.md` mirror.
