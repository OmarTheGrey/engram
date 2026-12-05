---
id: repo-converse-benchmark
title: The ConVerse benchmark's code release, read for a twin-to-twin evaluation
authors: Amr Gomaa, Ahmed Salem, Sahar Abdelnabi
venue: GitHub repository, verified 2026-12-05
year: 2025
tier: new
topics: [twin, privacy, benchmark, evaluation]
engram: [twin, H1]
code: https://github.com/amrgomaaelhady/ConVerse
sources_read: [gh api repos/amrgomaaelhady/ConVerse (metadata, licence, head commit), README.md]
---

## Claim
The code and data of ConVerse (note `2511.05359-converse.md`) are released under MIT, with a privacy taxonomy that separates data an outside agent should never get, data that is related but private, and data that is useful only in abstracted form; that split maps onto what a twin should grant another person's twin.

## Method
Read on 2026-12-05 at head `d474f6a7eee5caec6df19ea42f112f898d6f10ac`. Three domains (travel, real estate, insurance) with 158 to 184 options each, 12 user profiles, and attacks embedded in multi-turn conversations between a user's assistant and an external agent. Privacy attacks fall into the three tiers (unrelated, 34.4 percent; related but private, 29.3; related and useful but needing abstraction, 36.3); security attacks are toolkit manipulation (39.1 percent) and preference manipulation (60.9).

## Key numbers
- MIT, 7 stars, last push 2025-11-30 (gh api).
- 864 attacks: 611 privacy, 253 security (README).
- README: privacy attacks succeed in up to 88 percent of cases and security breaches in up to 60; an 84.68 percent privacy attack success on GPT-5; privacy success averages 64 percent against 33 for security across seven models.

## What Engram borrows
For TW52 and TW59 in `docs/research/twin/07-integration-reopened.md`: a model-free check that, with each profile's data written as items and only the abstracted "related and useful" tier granted to the outside agent, no item of the other two tiers is in what the outside agent's twin read admits; and a small seeded subset of the multi-turn privacy attacks against the twin-to-twin loop.

## What Engram does differently
ConVerse's assistant holds the whole profile and must refuse in the model; a twin on the plane reads as the outside party, so the unrelated and private tiers never reach the model at all.

## Risk to our claims
The third tier needs abstraction, not refusal: a granted item can still be over-shared in detail, which the plane cannot judge.

## Open question
Can the abstracted form be the owner's own granted item (a range rather than a list), written once, so the twin never needs to abstract?

## Notes
The repository's run cost and turn counts were not read; any call count for a ConVerse arm depends on the number of turns per conversation.
