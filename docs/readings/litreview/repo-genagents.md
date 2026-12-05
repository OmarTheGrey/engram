---
id: repo-genagents
title: genagents, the code release for interview-grounded generative agents of 1,000 people
authors: Joon Sung Park et al. (Stanford HCI)
venue: GitHub repository, verified 2026-12-05
year: 2024
tier: new
topics: [twin, methods, evaluation]
engram: [twin, H4]
code: https://github.com/StanfordHCI/genagents
sources_read: [gh api repos/joonspk-research/generative_agent (redirects to StanfordHCI/genagents), gh api repos/StanfordHCI/genagents (metadata, LICENSE, README, tree)]
---

## Claim
The paper's agent architecture (existing note 2411.10109) is released as a small library for building an agent from a person's data and querying it with survey-style and open-ended stimuli; the 1,000 interview-grounded agents themselves are withheld for privacy.

## Method
A `GenerativeAgent` has a scratchpad of personal attributes (`update_scratch`) and a memory stream stored as `memory_stream/nodes.json` and `embeddings.json`, with `remember(text, time_step)` and `reflect(anchor, time_step)`. It answers through `categorical_resp` (options), `numerical_resp` (a range) and `utterance` (dialogue), with prompts under `simulation_engine/prompt_template/` and OpenAI models (`gpt-4o-mini` in the example settings). The shipped bank is over 3,000 demographic agents built from General Social Survey data with fictional names, plus one sample agent of an author built with the paper's interview protocol. The AI interviewer is not in the repository.

## Key numbers
- Over 3,000 GSS-based demographic agents shipped; over 1,000 interview agents (2,000 hours of interviews) withheld (README).
- 640 stars, last push 2024-11-18, MIT (gh api, 2026-12-05).
- Accuracy numbers: see note 2411.10109; none stated in the README.

## What Engram borrows
The response API shape (categorical, numerical, open-ended against a held-out answer) is how the twin fidelity arm queries a twin on Twin-2K-500 (docs/research/twin/03-open-source.md, TWOS-5). The release policy, aggregated responses openly and individual responses only on review, is a model for how Engram would ever share twin evaluation data.

## What Engram does differently
genagents simulates a person's answers; Engram's twin returns what the person recorded and granted, and answers on their behalf only through a disclosed, grant-bounded surface. Memory in genagents has no scopes, owners or grants.

## Risk to our claims
None new beyond note 2411.10109: if interview-grounded simulation is what users want from a twin, a governed retrieval twin may look less capable in a demo than in an audit.

## Open question
Could the sample agent's interview transcript serve as a licensed (MIT) fixture for the twin's interview ingestion, or does it carry personal data that rule 12's spirit should keep out of fixtures?

## Notes
LICENSE: MIT, "Copyright (c) 2024 Joon Sung Park", commit 96854071. This settles the "code licence not checked" line in note 2411.10109, and the README's two-pronged access plan confirms the two-tier policy that note marked for verification. Open AI-interviewer alternatives found: friedrichgeiecke/interviews (PolyForm Noncommercial, ideas only) and HwHunter/LM-Interviewer (no licence file).

Related notes: `2411.10109-generative-agents-1000.md` (the paper this repository releases code for).
