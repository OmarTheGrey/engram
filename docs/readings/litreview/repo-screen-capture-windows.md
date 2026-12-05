---
id: repo-screen-capture-windows
title: Screen and work capture on Windows in December 2026 (screenpipe's licence change, omi's Windows capture pieces, OpenRecall, MIRIX, Pensieve)
authors: Screenpipe (Negentropy Labs); Based Hardware; OpenRecall; MIRIX; Pensieve maintainers
venue: GitHub repositories, verified 2026-12-05
year: 2026
tier: new
topics: [twin, ingestion, capture, privacy]
engram: [twin, govern]
code: https://github.com/screenpipe/screenpipe
sources_read: [gh api repos/screenpipe/screenpipe (metadata, commits?path=LICENSE.md, LICENSE.md at a072f77219 and at head, commit 81e412ff), screenpipe README, crates/screenpipe-engine/src/server.rs (route strings), packages/screenpipe-mcp/src/index.ts (tool names); gh api repos/BasedHardware/omi (metadata, LICENSE), desktop/windows/README.md, desktop/windows/src/main/rewind/captureDecision.ts, frameHash.ts, retentionRunner.ts, embeddingClient.ts, desktop/windows/src/shared/rewindExclusions.ts, desktop/windows/src/main/ocr/win-ocr-helper/Program.cs; openrecall/openrecall README, setup.py, openrecall/screenshot.py; Mirix-AI/MIRIX README, mirix/server/server.py, mirix/settings.py; gh api repos/arkohut/pensieve and its README]
---

## Claim
Consented capture of a person's work on Windows is now buildable from permissively licensed parts (omi's capture decision, exclusions and a stdio helper on the operating system's own OCR), while the most complete recorder, screenpipe, moved its core from MIT to a source-available commercial licence on 2026-06-10 that still allows research and educational use.

## Method
Read on 2026-12-05. screenpipe's LICENSE history: MIT from 2024-06-25; an `ee/` folder made proprietary on 2026-03-05; commit `81e412ff5315dd7f6e270bed1911fadb2de5dc44` ("license: move core from MIT to Screenpipe Commercial License", 2026-06-10, parent `892199f742e46d0c5d9e8c06687b35ca7c2b6547`, the last commit with the core under MIT). Its engine serves `localhost:3030` with a bearer key (`/search`, `/raw_sql`, `/memories`, `/workflows`, `/pipes`, `/retention/*`, `/data/delete-range` among the routes) and an MCP server. omi's Windows desktop app is Electron and TypeScript; its `captureDecision.ts` skips near-duplicate frames and forces a keyframe, `rewindExclusions.ts` lists password managers, screen recorders and sensitive window titles, `retentionRunner.ts` prunes old frames, and `win-ocr-helper/Program.cs` is a .NET stdio helper on `Windows.Media.Ocr`. OpenRecall takes a screenshot every 3 seconds and OCRs it with docTR. MIRIX's repository now holds only the screen-monitor prompts, not the capture client.

## Key numbers
- screenpipe: 22,657 stars, last push 2026-12-05; licence text free for "Personal, non-commercial use; Non-profit, educational, or research use" and a seven-day evaluation; "Versions of Screenpipe previously released under the MIT license remain available under the MIT license".
- omi: MIT, 14,106 stars, last push 2026-12-05; `DUP_HAMMING_THRESHOLD = 4`, `KEYFRAME_ANCHOR_MS = 30_000`; the Windows app needs Node 22.19 or later and notes that Node 24 breaks its jsdom tests.
- OpenRecall: AGPL-3.0, 2,980 stars, last push 2025-09-24.
- MIRIX: Apache-2.0, 3,526 stars; runs without Docker in a SQLite mode (`mirix/server/server.py`).
- Pensieve (formerly memos): Apache-2.0, 1,404 stars, "Supports Mac and Windows", last push 2026-07-19.

## What Engram borrows
Proposal TW58 in `docs/research/twin/07-integration-reopened.md`: a `packages/capture` built on omi's pure pieces (frame hash, capture decision, exclusions, retention) and the Windows OCR helper, recording only while the person has switched it on, into an owner-only store with a retention of days, from which a runner job proposes candidates the person reviews; or screenpipe as a sidecar under its research terms, read over its API.

## What Engram does differently
Every product here writes what it sees into its own memory; under Engram a capture store is never read by a grant, nothing reaches an item without the person's review, and the store is deleted whole at offboarding.

## Risk to our claims
Capture brings colleagues' words and faces into a person's machine; the authorship rule of ADR 0063 decision 4 keeps them `external`, but the capture store itself holds them until its retention ends.

## Open question
Which Node screen-grab route, outside Electron, would an omi port use on Windows (not read)?

## Notes
omi's embeddings go through its cloud proxy and its app signs in to its Firebase project; those parts are not taken. MIRIX's Knowledge Vault keeps secrets with a sensitivity level, the opposite of what a twin should hold.
