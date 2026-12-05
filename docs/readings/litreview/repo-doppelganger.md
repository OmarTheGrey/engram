---
id: repo-doppelganger
title: Doppelganger, a personal chat clone whose useful parts are a checksum redaction pack, a stylometry and an evaluation protocol
authors: Ong Yu Sheng
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, privacy, evaluation, methods]
engram: [twin, govern]
code: https://github.com/NotYuSheng/Doppelganger
sources_read: [gh api repos/NotYuSheng/Doppelganger (metadata, LICENSE, head commit, tree), README.md, docs/interview.md, docs/evaluation.md, docs/redaction.md, ingest/stylometry.py (head)]
---

## Claim
A hobby project for cloning one's own chat style has grown three parts worth more than its clone: national identifier detectors validated by check digits, a deterministic style match, and a held-out evaluation with a blind two-choice test.

## Method
Read at head `681ab52c4338216b3c943ea8eeb857772411c2ad`. `ingest/redaction/` (`universal.py`, `checksums.py` and country packs `us`, `gb`, `in_`, `cn`, `br`, `ca`, `my`, `sg`) detects card numbers (Luhn), IBAN (mod 97), Brazil's CPF, Canada's SIN, China's resident ID (MOD 11-2), the UK NINO, Aadhaar (Verhoeff), PAN, MyKad, NRIC and FIN, US SSN, email, IP and MAC addresses and API keys, by pattern and arithmetic with no model. `ingest/stylometry.py` computes reply length, message counts, emoji rate, punctuation habits, lowercase starts and similar features and a `style_match` distance. `docs/evaluation.md` holds out about 10 percent of conversations and scores chrF, style match, a blind two-choice test and a model judge, with a p-value against a coin flip. `ingest/adapters/` parses exports from seven chat apps; the LoRA route trains with LLaMA-Factory.

## Key numbers
- MIT ("Copyright (c) 2025 Ong Yu Sheng"), 18 stars, last push 2026-11-07 (gh api).
- Python 3.11 to 3.13 (required by LLaMA-Factory 0.9.4); ingestion runs on Windows from `setup.bat`; training needs a CUDA GPU.
- Evaluation results: none stated in the sources read.

## What Engram borrows
Proposal TW47 in `docs/research/twin/07-integration-reopened.md`: the checksum detectors ported into a core content guard beside the gitleaks rules (card E2.9) and used by TW22's third-party redaction; the stylometry as the deterministic check of TW19's voice profile; the evaluation protocol for a voice-fidelity proposal (TW59).

## What Engram does differently
Doppelganger redacts training data once; Engram's guard runs at every write and records each hold as a decision with its rule.

## Risk to our claims
Pattern detectors miss what they do not know (names, free-text addresses); a guard built on them narrows exposure and must not be described as removing personal data.

## Open question
Which identifiers matter most for the twin's likely users (Egyptian national IDs are not in the packs read)?

## Notes
Topics eight and nine of its interview were not read.
