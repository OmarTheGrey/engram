---
date: 2026-12-07
author: claude-agent
type: change
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/test/extract.test.ts
  - packages/core/test/unit/ingest.test.ts
  - research/configs/tw-extract-fixture.json
  - fixtures/cassettes/tw-extract-fixture
supersedes: none
---

**What.** Extraction is now a runner job on card D2's pattern. A scripted model proposes typed candidates with spans, and core's `landExtracted` decides each one. A verbatim own span lands as `import`, a paraphrase as `model`, everything else as nothing. Honcho's rules are ported into `packages/twin-agpl`, and Mem0's input structure shapes the default prompt.

**Why.** Rule 4 keeps the model call out of core, and rules 6 and 7 seed and cache it.

**Result.** `make run CONFIG=research/configs/tw-extract-fixture.json` replays with 0 new calls. Each seed proposes 11 candidates: 2 land as import, 3 as model, 4 are refused and 2 are repeats. The keyed preference's update proposal is recorded and not applied. The cassettes were recorded with this config's command alone, not by `make fixtures`. `config.ts` is unchanged: the schema lives in `extract.ts`, as D2's does in `induce.ts`.

**Consequence.** An engineering check: a live run needs a pre-registration entry first.
