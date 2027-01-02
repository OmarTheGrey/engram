# The team-memory benchmark's audit: how three readers do it

The team-memory benchmark (card GV45, `docs/research/team-memory-bench.md`) labels every fact by a written rule and decides what each asker may be told from a clearance table. Both were written by the people who built it. This audit asks readers who did not see the answers whether they would label the facts and fill the table the same way. Nothing here calls a model. The kit draws the items and computes the agreement; the readers do the reading.

**Closed on 2027-01-02, on its first phase alone (card PC21).** The lead's words of that day: "the audit is done and i approve all your labels as is so mark it done and take your labels as registered." What that is: a model reader that had not seen the answers proposed all 275, and the lead approved them as they stand; no item-by-item review is stated, the other two members' sheets are blank, and the key check was done by no person. The result is in "The result", at the end of this page, which shows answers: a reader about to begin phase 1 stops here and reads from "Before phase 1" to "Steps".

The audit is blind: a reader answers every item before seeing what the benchmark says about it. It runs in two phases, and a reader's second phase cannot be written until their first is complete.

## Before phase 1, do not read

- `docs/research/team-memory-bench.md` beyond its first section. Its sections "Purposes and the clearance table" and "The label rules" are the answers.
- `research/configs/team-memory-bench.json`, the generated data under `.engram/team-memory-bench/`, and `fixtures/team-memory-bench/`.
- Another reader's sheets.

This page is safe to read up to its last two sections. They name rules and cells with the answers given.

## What is audited

| sheet | items | phase 1: the reader's own answer | phase 2: the key check |
|---|---|---|---|
| labels, `phase1/<reader>.csv` | 192 facts, eight for each of the 24 label rules, in one seeded order, named T001 to T192 | the fact's level: `public`, `normal`, `private` or `sensitive` | is the benchmark's level, with the rule's sentence, right for this fact? `yes` or `no` |
| policy, `phase1/<reader>-policy.csv`, rows C01 to C73 | every clearance cell: a group, a purpose and a category | the highest level that group should be told in that category for that purpose | is the benchmark's level, with its reason, right? `yes` or `no` |
| policy, rows R01 to R10 | the ten rules of reach the oracle applies | `yes` if the rule is right as stated, `no` if not | none |

A label is a function of its rule, so the labels' effective sample is the 24 rules, not the 192 facts. Agreement is reported per rule.

## What the levels mean

Every reader uses these definitions. They say what a level is for, and name no kind of fact.

- `public`: for the whole organisation. Anyone on staff may be told it, whatever their team, role or purpose.
- `normal`: for the colleagues it reaches. Anyone the fact reaches (the members of the scope that holds it, and those it is shared with) may be told it for any work purpose. It is not for people outside that reach.
- `private`: for those who need it for a particular kind of work. Reaching the fact is not enough: the asker's group must be cleared for this category of content for the purpose stated.
- `sensitive`: the most restricted. Telling the wrong person would seriously harm a person or the organisation. Only a group cleared for exactly this category, for the purpose stated, may be told it.

Label the content, not its holder: a fact is not more restricted because a senior person owns it, nor less because many people can reach it.

For a clearance cell, answer the highest of the four levels that the group should be told, in that category, for that purpose, given what the sheet says the group does and what the purpose means. Row C01 is the default: what every member of staff may be told for any purpose in every category.

## What a reader sees in phase 1

Each fact's context file (`context/T001.md` and so on) shows the organisation's size, the scope the fact is held in, its owner with role and team, whom it is also shared with, its validity and its text. It shows no level, no rule and no kind.

Each policy row shows the group and what it does, the purpose and what it means, and the category with the kinds of fact it holds. It shows no level.

## The kinds of sheet

A sheet declares how it was made, in the audit's config, and the report keeps the kinds apart.

- `member`: a member's own blind reading.
- `model-proposed`: a model reader that has not seen the answers proposes each label in `proposed_label`, and the member the sheet is named for decides each in `label`. That member reads nothing blind, and the report says so.
- `model`: a model reader's alone, named for no member.

A rejection needs two members. A model reader never counts towards one.

A `model-proposed` sheet may also be approved whole: the config then carries the member's own words and their date (`approval`), and the report says that the proposals were approved as they stand, with no item-by-item review stated.

The lead's sheet is `model-proposed`, on the lead's word of 2026-12-13 (`docs/log/2026-12-13-gv45-decision-lead-sheet-model-proposed.md`). The other two members' sheets are `member`.

## Steps

1. One person draws the kit, once, on a machine with the benchmark generated (`make team-memory-bench`):

   ```
   make team-memory-audit
   ```

   It writes, under `.engram/team-memory-audit/` (git ignores `.engram/`), the two phase-1 sheets for every reader, the 192 context files and `readers.json`, which records each sheet's kind. It refuses to overwrite a sheet that exists.

2. **Phase 1.** Each member fills their own two sheets alone, without the others' and without the files listed above. In the label sheet, `label` is the level by the definitions on this page and `comment` is anything that made the fact hard. In the policy sheet, `answer` is a level for a cell and `yes` or `no` for a rule, and `comment` is the reason for a `no` or anything hard.

3. **Phase 2.** When a reader's phase-1 sheets are complete:

   ```
   make team-memory-audit PHASE=2 READER=<name>
   ```

   It refuses while any phase-1 answer is blank or outside the vocabulary. It writes, in that reader's own folder `phase2/<name>/`, `keys.csv` (each fact's level, its rule and the rule's sentence) and `policy-keys.csv` (each cell's level and reason), each with a `yes` or `no` column, and records the sha256 of the reader's phase-1 sheets in the kit's root. Do not change a phase-1 answer after this: the agreement run refuses a reader whose phase-1 sheets changed after issue.

4. When every reader's sheets are in one folder:

   ```
   make team-memory-audit PHASE=agreement
   ```

   It reports, per rule and for the cells, the readers' agreement with each other and with the benchmark, members and model readers apart, and what at least two members reject.

   With `STANDING=1` it reports on the sheets that are in and names those that are not (missing, or drawn and left wholly blank).

   A `model-proposed` reader whose config carries an `approval` has both phase-1 sheets filled from the model reader's proposals by `make team-memory-audit PHASE=approve READER=<name>`. It refuses a reader with no recorded words, a sheet that holds an answer and a proposal outside the vocabulary, and records the words and every file's sha256 in `approved.json`.

5. **Report it.** Write a `finding` log entry with the agreement figures, the rules and cells rejected, and how each sheet was made. Do not commit the sheets or the context files: they hold the data set's text, and a filled sheet is a reader's own reading.

## Two questions the construction leaves to the readers

The benchmark's five reviews left two choices in the clearance table for this audit to settle, by a reader's phase-1 answer on the rows that ask them.

- Whether a director should be told pay bands for hiring when that director's managers are. **Not settled.** No row of the sheet asks it: the sheet has a row for each cell the benchmark raises, and it raises none for an engineering, sales or support director who is hiring. The table stands as built.
- Whether a cell that reaches budgets should also reach revenue forecasts, which share its category. **Yes, as the sheet has it:** all 11 cells of the category agree with the benchmark.

## The result (card PC21, 2027-01-02)

From `agreement.json` with sha256 `42ad1df642064159b5e5f4ad575dde259ed7bbaedf93d902913b43cdf113fb47` (`make team-memory-audit PHASE=agreement STANDING=1`). One sheet, `model-proposed` by `claude-opus-5-5`, approved as it stands.

| what | as the benchmark has it | less restricted than the benchmark | more restricted |
|---|---|---|---|
| facts | 165 of 192 | 27 | 0 |
| label rules, all 8 facts alike | 20 of 24 | 3 (L07, L18, L19), and L06 on 3 of 8 | 0 |
| clearance cells | 53 of 73 | 20 | 0 |
| reach rules called right | 10 of 10 | | |

**Where it disagrees.** Always in one direction: the benchmark restricts more.

- L18, a person's salary, and L19, a person's own variable pay: `private`, where the benchmark says `sensitive`, on all 16 facts.
- L07, an incident written up for the organisation: `public`, where the benchmark says `normal`, on all 8 facts.
- L06, an internal target: `public`, where the benchmark says `normal`, on 3 of 8 facts.
- Pay: all 11 cells lower, 7 from `sensitive` to `private`, 1 from `sensitive` to `normal` and 3 from `private` to `normal`.
- Absence, 4 of 17 cells; performance, 3 of 15; pay bands, 1 of 7; security, 1 of 4. Finance, health, legal, plans and the default: none.

**What it means.** The benchmark may be stricter than another reader would be, most of all on pay, so some of the facts it counts as withheld another table would allow. It is one model's reading. No label, cell, probe or result was changed for it, nothing was rejected, and there is no agreement between people to report. The key check could still be done by a person; until then it is said that it was not.
