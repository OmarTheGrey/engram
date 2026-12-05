---
id: repo-openclaw-memory-plugin
title: OpenClaw's memory slot and plugin SDK, read as a front door for a governed twin
authors: OpenClaw Foundation and contributors
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, integration, interop, typescript]
engram: [twin, govern, plane]
code: https://github.com/openclaw/openclaw
sources_read: [gh api repos/openclaw/openclaw (metadata, LICENSE, head commit), README.md, docs/plugins/sdk-overview/memory-and-context.md, src/plugins/registry-registrars-memory.ts, src/plugins/tool-types.ts, extensions/memory-lancedb/index.ts, the listing of extensions/, garrytan/gbrain openclaw.plugin.json]
---

## Claim
A personal assistant runtime with channels to Slack, Teams, WhatsApp, Telegram and more lets one plugin own its memory, and it tells that plugin, per call and from the host rather than from the model, whether the turn is the owner's own or someone else's in a conversation; that is exactly the distinction a twin answering colleagues needs.

## Method
Read the memory and context page of the plugin SDK documentation, the registrars and tool types, and the LanceDB memory plugin as an example, at head `893e9f31681edabe0338d852090c2034a0981ee5`. A memory plugin is `definePluginEntry({ id, name, kind: "memory", configSchema, register(api) })` and calls `api.registerMemoryCapability({ providerRuntime })`; a context engine is the other exclusive slot (`api.registerContextEngine`). `providerRuntime.open({ agentId, context })` returns a caller-bound handle with `capabilities`, `search`, `get` (an explicit `ok` or `not_found`), `health`, `close`, and optional `candidates`, `refresh` and `store` (returning `stored` or `rejected` with a reason). The caller context carries an authority of kind `operator`, `session` or `host`, and a `MemoryAudience` of `owner-private` or `conversation`; tool calls carry a trusted `requesterSenderId` "from inbound context (runtime-provided, not tool args)", `senderIsOwner` and the channel.

## Key numbers
- MIT ("Copyright (c) 2026 OpenClaw Foundation"), 395,662 stars, last push 2026-12-05 (gh api).
- Windows installer by PowerShell; the npm route needs Node 24.16.0 or later on 24.x (README).
- Channel extensions read in the listing include slack, msteams, whatsapp, telegram, discord, googlechat, signal, matrix and sms.

## What Engram borrows
A plugin `@engram/openclaw` on `packages/kit`: owner-private reads as the owner, a conversation turn reads as the Engram actor that the trusted sender id maps to (a table kept in Engram, never inferred), an unmapped sender refused; `get` answers `not_found` for an item the plane withholds, which matches ADR 0063's single refusal. An `ask_twin` tool on the same plugin gives TW13's evidence and TW15's label on every channel (proposal TW54 in `docs/research/twin/07-integration-reopened.md`).

## What Engram does differently
OpenClaw trusts its own memory plugin to decide; Engram decides every read in the plane, as the asker, with a reason and an event the owner can read.

## Risk to our claims
OpenClaw keeps its own transcripts on the owner's machine, which hold whatever the twin said; Engram's erasure does not reach them, so offboarding must delete the twin's OpenClaw workspace whole, and the receipt must say so.

## Open question
Is the host's sender identity strong enough to stand for ADR 0042's verified asker, or must a colleague pair once with a key before the plane admits a grant?

## Notes
The README says a daily update check is on by default. GBrain plugs into the context engine slot the same way (`openclaw.plugin.json`, `kind: "context-engine"`), which shows an outside project can own a slot.
