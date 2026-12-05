---
id: repo-memory-engines-reopened
title: Seven memory engines re-read for the twin, December 2026 (memU, MemoryOS, LongMemory, Supermemory, mem0ai/openmemory, Khoj, Mem0's live prompts)
authors: NevaMind-AI; BAI-LAB; CaviraOSS; Supermemory; Mem0; Khoj
venue: GitHub repositories, verified 2026-12-05
year: 2026
tier: new
topics: [store, consolidation, profile, methods]
engram: [twin, plane]
code: https://github.com/NevaMind-AI/memU
sources_read: [gh api metadata, LICENSE and head commit of khoj-ai/khoj, NevaMind-AI/memU, BAI-LAB/MemoryOS, CaviraOSS/LongMemory, supermemoryai/supermemory, mem0ai/openmemory, mem0ai/mem0; memU src/memu/hosts/bridging/instructions.py; MemoryOS memoryos-pypi/mid_term.py, memoryos.py, prompts.py, requirements.txt; LongMemory src/core/memory/decay_engine.ts, src/core/create_memory.ts, src/core/engine/perception_parser.ts, ARCHITECTURE.md (grep); Supermemory apps/docs/self-hosting/local-vs-enterprise.mdx, overview.mdx, releases; mem0ai/openmemory README and openmemory-archive/README.md; Mem0 mem0/configs/prompts.py, mem0/memory/main.py (grep), mem0-ts/src/oss/src/prompts/index.ts, mem0-ts/src/oss/src/memory/index.ts (grep), mem0-ts/src/oss/src/utils/entity_extraction.ts (header); Khoj documentation/docs/get-started/setup.mdx, src/khoj/app/settings.py, pyproject.toml]
---

## Claim
Of seven engines once read as "ideas only", none should run under the plane as a twin store, and three hold a small, portable piece: MemoryOS's heat score as a trigger for consolidation, LongMemory's pure TypeScript decay curve, and the input structure of Mem0's live extraction prompt.

## Method
Read on 2026-12-05 for the employee twin study; this note adds to `repo-supermemory.md`, `repo-longmemory-openmemory.md` and `repo-mem0-v3-entity-linking.md` and corrects them where the code moved. memU now has the host agent edit Markdown memory files itself on a schedule (`MEMORY_JOB_TEMPLATE`: do nothing, patch or create), with templates replaced from its server when reachable. MemoryOS scores a mid-term segment as visits plus interaction length plus recency (`compute_segment_heat`) and updates the profile when the hottest reaches 5.0. LongMemory's `decay_engine.ts` decays activation in hot, warm and cold tiers; its public `Memory` interface has no delete and its architecture says content and provenance are immutable. Supermemory's server is "built from a separate, non-public codebase". mem0ai/openmemory is now a CLI that moves coding sessions between harnesses; the old server is archived. Khoj installs on Windows with pip (`khoj[local]`) and an embedded Postgres (`pgserver`, `USE_EMBEDDED_DB=true`) that needs pgvector; it is a second retrieval stack with agents, automations and WhatsApp, and adds no twin capability Engram lacks. Mem0's live path in Python and TypeScript uses only `ADDITIVE_EXTRACTION_PROMPT`; `FACT_RETRIEVAL_PROMPT` and `DEFAULT_UPDATE_MEMORY_PROMPT` remain in `prompts.py` but are not called.

## Key numbers
- memU: Apache-2.0 text in `LICENSE.txt` (GitHub reports NOASSERTION), 14,664 stars, last push 2026-12-01.
- MemoryOS: Apache-2.0, 1,634 stars, last push 2026-07-07; `RECENCY_TAU_HOURS = 24`, `H_PROFILE_UPDATE_THRESHOLD = 5.0`; `requirements.txt` pins `faiss-gpu`, whose 1.16.1 release has only a manylinux wheel.
- LongMemory: Apache-2.0, 4,612 stars, last push 2026-12-05; decay rates 0.005, 0.02 and 0.05 per day, tier boundaries 7 and 30 days, floor 0.05, reinforcement gain 0.2.
- Supermemory: repository MIT, 32,060 stars; self-hosted binary free to 10,000 stored documents (docs); the final `server-v0.0.9` release ships no Windows binary; `containerTag` routes shut down on 31 December 2026.
- mem0ai/openmemory: MIT, 110 stars, last push 2026-07-29.
- Khoj: AGPL-3.0, 38,354 stars, last push 2026-08-02; Python 3.10 to below 3.13.

## What Engram borrows
For TW26, the heat score as an explainable "consolidate when hot" trigger, with visits counted from read events the plane already logs. For retention ranking, LongMemory's decay curve as a pure helper (it scores, never deletes). For TW25, Mem0's split of observation date from current date, its deduplication inputs and `linked_memory_ids`, with `attributed_to: assistant` replaced by a refusal.

## What Engram does differently
memU lets the agent edit memory files directly, which is the write path the plane exists to gate; LongMemory and Supermemory cannot delete an item on request, which an erasure receipt needs.

## Risk to our claims
Nothing here weakens a claim; the deny list of TW26 is confirmed by contrast (MemoryOS's 90 personality dimensions, Mem0's extraction of health and emotional states).

## Open question
Would a heat trigger or a count trigger (Honcho's 50 new items) give fewer pointless consolidation runs on a twin's sparse writes?

## Notes
Mem0's TypeScript entity step uses the `compromise` package with a regex fallback, which answers the open question in `repo-mem0-v3-entity-linking.md`.
