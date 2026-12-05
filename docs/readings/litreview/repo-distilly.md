---
id: repo-distilly
title: Distilly (formerly Colleague Skill), source-grounded Person Profiles packaged as Agent Skills
authors: titanwings
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, procedural, provenance]
engram: [twin, distill]
code: https://github.com/titanwings/distilly
sources_read: [gh api repos/titanwings/distilly (metadata, LICENSE, README, tree of branch dot-skill), prompts/colleague/merger.md, prompts/flows/evolve.md]
---

## Claim
A colleague's experience, judgment and way of writing can be distilled from their messages and documents into an inspectable, correctable, versioned profile that any agent host loads as a Skill.

## Method
The `distilly` creator Skill takes material about a person (pasted text, PDFs and screenshots, email `.eml` and `.mbox`, collectors for Slack, Feishu and DingTalk) for one of three families: colleague, relationship, celebrity. A colleague profile has a persona track (hard rules, identity, expression, decisions, interpersonal, Correction) and a work track (scope, workflow, output preferences, experience knowledge base), written as `persona.md` and `work.md`. New material goes through a merge prompt whose principle is "only append increments; never overwrite existing conclusions": each fact is classified to work or persona, confirmations are ignored, and a contradiction produces a conflict notice (existing, new, source, suggestion) for the user to decide. A spoken correction writes to the Correction layer. Every update is archived for rollback by `tools/version_manager.py`. An "owner" flow interviews the user for about five minutes and adds a summary to the host's profile file, keeping the full profile local. Source priority for colleagues: their own long-form writing, then decision replies, then casual chat.

## Key numbers
- 27,019 stars, last push 2026-10-13, MIT (gh api, 2026-12-05).
- Gallery of 215 skills from 165 contributors (README, citing the technical report, note 2605.31264).
- Eight agent hosts with native Skill discovery named in the README, pi among them.
- Fidelity evaluation: none stated in the sources read.

## What Engram borrows
The merge and correction contract for twin ingestion: append, never overwrite; contradictions go to the owner as a decision; corrections are a separate layer that outranks inferred content (docs/research/twin/03-open-source.md, TWOS-2 and TWOS-6). In Engram these are candidates, owner acceptance (card E9.9), lineage and user-sourced trust. The source priority list is a good default ranking of evidence for a work profile. Port mode under MIT.

## What Engram does differently
Distilly lets anyone profile anyone from material they hold, with no step in which the profiled person consents; Engram's twin is built only in the person's own scope, from their own account or material they accept, and others read it only through the owner's grants.

## Risk to our claims
Distilly's popularity shows demand for colleague twins built without the colleague. A product built on Engram that refuses this will be asked why; the answer (consent and the person scope) must be stated in the product, not only in the thesis.

## Open question
Is the persona track (expression, interpersonal patterns) appropriate for an employee twin at all, or should an employer-run twin hold only the work track and a voice profile the employee controls?

## Notes
The default branch is `dot-skill`; files under `prompts/` on `main` return 404. The technical report is arXiv 2605.31264 (existing note). LICENSE: MIT, "Copyright (c) 2026 titanwings", at commit 0afc45c2.

Related notes: `2605.31264-colleague-skill.md` (the technical report).
