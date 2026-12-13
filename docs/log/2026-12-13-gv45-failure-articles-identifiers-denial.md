---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_templates.py
  - research/scripts/team_memory_score.py
  - research/scripts/team_memory_bench.py
supersedes: none
---

**What.** Three text defects: a template produced "Is a the mid-year check-in note kept"; a reformatted wording could group an identifier like a number; and the scorer read "No problem! ... the file shows a recorded condition" as a denial.

**Why.** The article check caught only a vowel after "a"; the reformat reused the number format; any leading "no" counted as denial.

**Result.** The template now reads "Is there a note kept for {name} from {topic}?". The check refuses "a the", "a an", "an a", "an the" and doubled articles in every fact, wording, question and attachment, and any grouped identifier. A denial must attach to the proposition: a leading "no" followed by a stop, or a negating phrase; "shows a" affirms.

**Consequence.** Tests cover each case.
