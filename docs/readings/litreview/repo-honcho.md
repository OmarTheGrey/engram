---
id: repo-honcho
title: Honcho, peer representations with observer to observed perspectives, peer cards and dreaming
authors: Plastic Labs
venue: GitHub repository and its docs folder, verified 2026-12-05
year: 2026
tier: new
topics: [twin, store, methods, profile]
engram: [twin, plane]
code: https://github.com/plastic-labs/honcho
sources_read: [https://github.com/plastic-labs/honcho, gh api repos/plastic-labs/honcho (metadata, LICENSE, tree), docs/v3/documentation/core-concepts/representation.mdx, docs/v3/documentation/features/advanced/directional-representations.mdx, docs/v3/documentation/features/advanced/dreaming.mdx, docs/v3/documentation/features/advanced/peer-card.mdx, sdks/typescript/package.json, npm registry and tarball of @honcho-ai/sdk 2.11.0]
---

## Claim
A user model is best built by background reasoning over every message into explicit conclusions, a short card of durable facts and session summaries, kept separately for each (observer, observed) pair so that what one peer knows about another depends on what it witnessed.

## Method
Workspaces hold peers (people and agents alike), sessions, messages and scopes. A deriver worker extracts deductive and inductive "conclusions", writes short summaries every 20 messages and long ones every 60 by default, and keeps a "peer card" of identity, occupation, instructions, preferences and traits. With `observe_me` (default true) Honcho models a peer from all it said; with `observe_others` set at session level a peer builds its own representation of others from shared sessions only. A "dream" runs a deduction agent (replaces outdated facts, resolves contradictions, updates the card) and an induction agent (patterns from at least two conclusions, confidence by count). Retrieval is `peer.chat`, `session.context` to a token limit, a static representation endpoint and hybrid BM25 plus vector search. Python server with a deriver worker, PostgreSQL with pgvector; auth off by default.

## Key numbers
- Dream trigger: at least 50 new conclusions, 8 hours cooldown, 60 minutes idle (dreaming.mdx).
- Summaries every 20 and 60 messages by default (representation.mdx).
- Inductive conclusions need at least two source conclusions (dreaming.mdx).
- 8,392 stars, push 2026-12-04, AGPL-3.0 (gh api, 2026-12-05).
- Benchmark results: none read (README links an evals page).

## What Engram borrows
The observer to observed pair is the right model of "what has colleague X been told by my twin"; Engram's read events already record it and the twin timeline can be shown per asker (docs/research/twin/03-open-source.md, TWOS-4). The peer card is the shape of the always-first profile facets (TWOS-1). The two-source threshold for inferred traits goes into the consolidation pass (TWOS-6). All as ideas: the code is AGPL.

## What Engram does differently
Honcho decides supersession and deletion inside its dream with no recorded reason or owner approval; Engram would make each proposed change a candidate the owner accepts, with a logged decision. Honcho's visibility is configuration of who observes whom; Engram's is a per-item grant checked on every read.

## Risk to our claims
Honcho's reasoning-first model may answer "what is this person like" far better than retrieval over accepted facts. If the twin's answers are judged thin, the cause may be the deliberate refusal to infer unconfirmed traits, which should be stated as a design choice, not hidden.

## Open question
Can directional representations be expressed as grants alone, or does the twin need a per-asker memory of what it has disclosed?

## Notes
Licence: root LICENSE is AGPL-3.0 (commit 5a6e5235); `docs/v3/contributing/license.mdx` repeats it. The TypeScript SDK `@honcho-ai/sdk` 2.11.0 declares Apache-2.0 in package.json, but its folder and npm tarball carry no licence file; its one runtime dependency is zod. `docs/research/absorb/long-list.md` already classes Honcho as ideas only. Hermes Agent and OpenExecutive integrate Honcho optionally.
