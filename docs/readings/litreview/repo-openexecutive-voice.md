---
id: repo-openexecutive-voice
title: OpenExecutive's voice profile, ghostwriter and AI disclosure for writing as a person
authors: ForeAct Labs
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, governance, methods]
engram: [twin, govern]
code: https://github.com/ForeactLabs/OpenExecutive
sources_read: [gh api repos/ForeactLabs/OpenExecutive (metadata, LICENSE, README, tree), docs/architecture.md (grep), packages/core/openexecutive/delegation/voice.py, packages/core/openexecutive/delegation/ghostwriter.py, packages/core/openexecutive/delegation/disclosure.py, packages/core/openexecutive/attunement/style.py]
---

## Claim
A system can draft email in a person's own voice without fine-tuning by learning a small, bounded, code-validated profile of how they write from their sent mail, and by giving the drafting call no tools and a disclosure line the person controls.

## Method
`delegation/voice.py` reads up to 40 recent sent messages, keeps only the person's own words (quoted replies, automatic mail and mail the system drafted for them are skipped), and makes one forced-tool model call that returns a profile. Code then validates every field: habits and things to avoid are short sentences about the writing that pass a deny-list (no actions, links, handles, amounts, tool or roster names); greetings and sign-off are short; exemplars must be verbatim from a sample with emails and phone numbers masked; length, formality and audience are enums; the signature comes from the mail provider, not the model. The person can show, edit, lock and reset the profile; a locked profile is never relearned; every change is kept in a history table. `delegation/ghostwriter.py` writes one email as the person with no tools, given only the thread (marked as other people's data), the intent, the recipients, the voice and the writer's own lessons and matching facts; output links and addresses not in the intent, signature or recipients are removed. `delegation/disclosure.py` appends "Drafted and sent by my AI assistant." under two per-person switches. `attunement/style.py` learns how the system should write to a person, each rule citing the person's own reaction or verbatim request.

## Key numbers
- Voice limits: 8 habits, 6 things to avoid, 3 exemplars of at most 280 characters, rules of 8 to 160 characters, greeting and sign-off at most 60 characters, at least 5 and at most 40 samples (constants in voice.py).
- Ghostwriter caps: body 6,000 characters, subject 200, at most 5 open questions (constants in ghostwriter.py).
- Disclosure defaults: on for unreviewed sends, off for approved sends (disclosure.py docstring).
- 5,863 stars, created 2026-06-11, last push 2026-12-05, Apache-2.0 (gh api, 2026-12-05).
- Voice fidelity evaluation: none stated in the sources read.

## What Engram borrows
The voice profile as a person-scope item with these limits, its deterministic validation as a content guard in core, its learner as a model call outside core, owner lock and history as lineage (docs/research/twin/03-open-source.md, TWOS-3); and the disclosure rule and tool-less drafting for answering and writing on behalf (TWOS-4). Port mode under Apache-2.0, with the NOTICE handling the convention requires.

## What Engram does differently
OpenExecutive stores the profile in its own SQLite tables and trusts its routes' principal checks; in Engram the profile would be an owned, granted item, every read of it an event, and a colleague's twin answer could use it only under a grant.

## Risk to our claims
The deny-list is lexical, and the code's own docstring says it narrows rather than closes the injection space. If the voice profile is treated as safe because it passed validation, a crafted sample could still carry an instruction; keep it reaching only the owner's own drafting turns by default.

## Open question
Does a five-exemplar voice profile reach the email authorship-verification levels reported in note 2509.14543, or does the summarised habit list lose what verbatim exemplars carry?

## Notes
OpenExecutive integrates Honcho optionally (`HONCHO_ENABLED`); the style module states it never reads or writes Honcho. The product is a virtual executive over nine specialist agents with approvals, a scheduler and channel integrations; only the delegation and attunement modules were read. LICENSE Apache-2.0 at commit ac731e3a; the root NOTICE reads "Open Executive, Copyright 2025 Open Executive Contributors" and points to the licence, so a copy carries that notice into Engram's NOTICE.
