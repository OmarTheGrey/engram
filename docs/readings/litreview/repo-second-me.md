---
id: repo-second-me
title: Second Me, the repository of a locally trained "AI self" (lpm_kernel L0, L1, L2)
authors: Mindverse
venue: GitHub repository, verified 2026-12-05
year: 2025
tier: new
topics: [twin, store, methods]
engram: [twin]
code: https://github.com/mindverse/Second-Me
sources_read: [https://github.com/mindverse/Second-Me, gh api repos/mindverse/Second-Me (metadata, LICENSE, tree), lpm_kernel/L1/shade_generator.py, lpm_kernel/L1/bio.py]
---

## Claim
The paper's three-layer personal memory (note 2503.08102) ships as a runnable local system that trains a small personal model on a user's own data and exposes it as an "AI self" others can reach on a network "with your permission".

## Method
The code is organised by layer under `lpm_kernel/`. `L0/` generates the raw-data layer. `L1/` builds natural-language memory: `bio.py` defines notes, chunks, clusters, a `ShadeTimeline` and a `ConfidenceLevel`; `shade_generator.py` clusters memories into "shades" (aspects or interests of the person) with prompts for an initial shade, a merge, an improvement and a perspective shift into the person's voice, run at temperature 0; `topics_generator.py` and `status_bio_generator.py` produce topics and a status bio. `L2/` holds the training pipeline (`data_pipeline/`, `dpo/`, `merge_lora_weights.py`, GGUF conversion for local inference). The README offers Docker (`make docker-up`, UI on localhost:3000) and an integrated setup, uses Qwen2.5 base models and GraphRAG for data synthesis, and gives example model sizes per memory budget, from about 0.4B to about 3.5B parameters for 8 to 32 GB.

## Key numbers
- 15,706 stars, last push 2025-09-30, Apache-2.0 (gh api, 2026-12-05).
- README size table: 8 GB memory supports about 0.8B (Docker, Windows or Linux) to about 1.0B (integrated); 32 GB about 2.8B to about 3.5B; labelled as examples only.
- Evaluation numbers: none in the README; see note 2503.08102 (Table 2 of the paper).

## What Engram borrows
The "shade" as a unit: a named aspect of the person with a timeline and a confidence level, which maps onto a twin profile facet item with a validity window (docs/research/twin/03-open-source.md, TWOS-1). The perspective-shift prompt is a reminder that speaking as a person and speaking about them are different outputs, which the twin's answer template (TWOS-4) keeps apart.

## What Engram does differently
Second Me trains the person into weights and runs the result locally; Engram keeps every fact an owned, granted, erasable item and trains nothing. Note 2503.08102 states the consequences for scoping and erasure.

## Risk to our claims
The repository has had no push for fourteen months, so its "network of AI selves" was never specified as a protocol; nothing here threatens Engram's claims, but it also means no twin-to-twin design can be borrowed from it.

## Open question
Would L1 alone (bio, shades, topics) give an employee twin most of the value without L2, and can L1's outputs be written through the plane as candidates?

## Notes
Licence: Apache-2.0 at master d0e40251; `lpm_kernel/L2/gguf-py/LICENSE` exists and was not read. The L1 generators call an OpenAI-compatible client directly, so a port would move every call behind an injected ModelCall. Permission model for the network: not documented in the README.

Related notes: `2503.08102-second-me.md` (the paper this repository implements).
