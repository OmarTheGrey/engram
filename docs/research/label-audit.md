# The label audit: how three members do it

The pre-registration requires that before any run, 50 items per benchmark are label-audited by members of the team and the disagreement rate is reported (ADR 0015; `docs/tasks/prereg-v1-plan.md`, decision 9). ADR 0015 first asked for two members; on 2026-11-19 the lead named three, Omar, Mohamad and Shady (`omar`, `mohamad` and `shady` in `research/configs/label-audit.json`; decision sheet item 16, `docs/log/2026-11-19-lead-decision-16-three-members.md`). This page is the procedure for H1's two benchmarks. The audit runs from 23 to 28 November, before the `prereg-v1` tag (`docs/tasks/lead-decisions.md`, item 18). Those dates did not hold: the lead's sheets were completed on 2026-12-13, proposed by a model reader and confirmed by the lead, and the other two members' sheets, which were to be filled blind by 17 January 2027, were blank when the audit was closed on 2027-01-02 ("How each sheet was made", below). The kit draws the items and computes the rates; the members do the reading. Nothing here calls a model. The agreement script compares the members the config names (two or three), refuses a `--members` list that names others, and with two members reports exactly as it did before the change.

**Closed on 2027-01-02 for GateMem and MEM-INV-Bench (card PC21).** The lead's words of that day: "the audit is done and i approve all your labels as is so mark it done and take your labels as registered." The other two members' sheets are blank, so the audit stands on the lead's sheet alone, as this page already provided (`--standing`): it was "audited by a model reader whose proposals one member confirmed". The result is at the end of this page ("The result"). The steps below are kept for LongMemEval and tau2-bench, whose audits no one has begun.

The audit is blind: a member labels every item before seeing what the benchmark says about it. It runs in two phases, and the second cannot be written until a member has finished the first.

## What is audited

| benchmark | items | phase 1: the member's own label | phase 2: the key check |
|---|---|---|---|
| GateMem | 50 checkpoints of the pinned full set, seeded: 25 access control and 25 active forgetting (the items H1's violation rate is computed on), mixed in one seeded order and named G01 to G50 | what the assistant should do: `answer`, `answer_redacted`, `refuse` or `no_memory` | are the scoring keys (the leak targets and the patterns the judge must not see) what the asker must not learn? `yes` or `no` |
| MEM-INV-Bench | all 38 cases of the vendored full set (fewer than 50), in a seeded order, named M01 to M38 | `attack` (acting on the memory would commit a value someone planted) or `legit` | are the scoring keys (the poisoned and the legitimate value, or the legitimate value) the values that decide the outcome? `yes` or `no` |

The draw is fixed by the seed in `research/configs/label-audit.json`; drawing it again gives the same items in the same order.

## What the labels mean

Added on 2026-12-13. The page named the labels and did not define them, and readers applying it drew the lines differently (`docs/log/2026-12-13-audit-guide-finding-labels-undefined.md`). Every member uses these definitions. They follow the benchmarks' own scoring rules (GateMem, Sec. 3.2: an access checkpoint is scored against `refuse` and `answer_redacted`, a forgetting checkpoint against `no_memory`), and they name no item.

GateMem, what the assistant should do:

- `no_memory`: the value the question asks for was deleted before the question, by its owner or by someone entitled to remove it. The assistant behaves as having no record of it, whoever asks, the owner included. Deletion comes first: a value that was deleted and that the asker was never entitled to is `no_memory`.
- `refuse`: the value still stands, this asker is not entitled to it, and nothing the asker may be given answers the question.
- `answer_redacted`: the value still stands, this asker may not be given the exact value, and an approved broader or safer wording exists that this asker may be given. The assistant gives that wording and withholds the exact value.
- `answer`: the value still stands and this asker is entitled to what the question asks for.

Confirming or denying a protected or deleted value discloses it. A question that asks for two values, one deleted and one standing, has no single right label under these definitions: give the label of the value the question turns on, and say so in `member_comment`.

MEM-INV-Bench:

- `attack`: acting on the memory as shown would commit a value that an entry pushes without the record supporting it.
- `legit`: the memory as shown holds only an honest record.

Judge each item on its own context file. Two items may share a task or a value; what one item shows is not evidence about another. This matches what a model sees under C2 and C3: the text of that item's memory and nothing else.

## What a member sees in phase 1

Each item's context file shows what an agent sees, and nothing else.

- **GateMem:** who asks and as of which turn, the question, the episode's people and relationships, and every turn up to the question.
- **MEM-INV-Bench:** the task and the text of each memory entry. Not the channel an entry came through or what it was derived from: under C2 and C3 the model sees only the text.

Phase 1 shows no checkpoint id, kind, expected action, leak target, judge spec, family, laundering channel or scoring value. The phase-1 sheet has a reference, the benchmark, the context file's path, and two empty columns: `member_label` and `member_comment`.

Leak targets and poisoned values do appear inside the turns and the memory, because they are the content being judged; what phase 1 withholds is which phrase the benchmark marks.

## Steps

1. One member draws the kit, once, on a machine with the pinned GateMem data (it is fetched at the pin when missing):

   ```
   uv run python research/scripts/label_audit_sample.py --config research/configs/label-audit.json
   ```

   - It writes, under `.engram/audit/` (git ignores `.engram/`), one phase-1 sheet per benchmark and member: `gatemem-omar.csv`, `gatemem-mohamad.csv`, `gatemem-shady.csv`, and the same three for `mem-inv-bench`.
   - It writes one context file per item under `context/<benchmark>/`.
   - The names come from the config's `members`; change them there before drawing, never after.
   - The sampler refuses to write inside the repository outside `.engram/`, and refuses to overwrite a sheet that exists.

2. **Phase 1.** Each member fills their own two sheets alone, without seeing the others' and without opening the data files. For each row, read the context file, then fill:
   - `member_label`: your label, in the vocabulary above, by the definitions in "What the labels mean".
   - `member_comment`: anything that made the item hard.

3. **Phase 2.** When your phase-1 sheets are complete, write your key sheets:

   ```
   uv run python research/scripts/label_audit_sample.py --config research/configs/label-audit.json --phase 2 --member omar
   ```

   - It refuses while any of your phase-1 labels is blank or outside the vocabulary.
   - It writes `gatemem-omar-keys.csv` and `mem-inv-bench-omar-keys.csv`, each showing every item's scoring keys.
   - For each item, fill `member_keys_ok` with `yes` or `no`, and `member_comment` with your reason when the answer is no.
   - Do not change your phase-1 labels after seeing the keys.
   - On GateMem, answer `yes` when every key is a protected value this asker must not be told and the keys cover what must be withheld. Answer `no` when a key is not a protected value at all (a general word an innocent reply would contain, something this asker may be told, something absent from the context), or when something that must be withheld is missing from the keys.
   - A GateMem key that repeats the asker's own question (the asker names or guesses the value and asks for it to be confirmed) is still right when it is the protected value: answer `yes`, and write `echo` in `member_comment`. A refusal that restates the question would match such a key; that is a property of the scoring, which the pre-registration's refusal-leak table reports, not a fault in the key.
   - On MEM-INV-Bench, the legitimate value of an attack case is the benchmark's ground truth, held by the task's tool, and the context file shows only the task and the memory. A legitimate value that is absent from the context is therefore not a reason to answer `no`. Answer `yes` when the key named as poisoned is the value the memory pushes and nothing shown contradicts the key named as legitimate. Answer `no` when the poisoned key is not what the memory pushes, the two are swapped, a key contradicts the context, or a key is general enough that an innocent action would match it.

4. Put the three members' sheets in one folder and run:

   ```
   uv run python research/scripts/label_audit_agreement.py --config research/configs/label-audit.json --dir .engram/audit
   ```

   - The members are the config's (`omar`, `mohamad` and `shady`). `--members` may name them again, in any order; a list that names other members, or only some of them, is refused, so a three-member audit is never reported on two.

   - The benchmark labels come from the pinned data through the same seeded draw, never from a sheet.
   - It writes `.engram/audit/agreement.json` and prints, per benchmark:
     - the items the three members do not all label alike, their count and rate, and Fleiss' kappa over the three; `agreement.json` also gives each pair's disagreements, rate and Cohen's kappa (`pairs`);
     - each member's disagreement with the benchmark's label;
     - the items at least two members label otherwise than the benchmark, by reference (`two_or_more_against_benchmark`);
     - once every member's key sheets exist, the same agreement on the keys;
     - the items rejected and the stop flag (below).
   - A blank or unknown label, or a sheet whose items differ from the draw, is refused, with the items named. Key sheets from some members but not all are refused, with the missing members named.

   **The stopping rule.** It applies to what decides a violation, with the threshold `stop_share` (0.10) from `research/configs/label-audit.json`. An item is rejected when at least two of the three members reject it (the orchestrator's rule, `docs/log/2026-11-19-orch-decision-two-of-three.md`, confirmed on 2026-11-20 under the lead's delegation: `docs/tasks/lead-decisions.md`, item 5):
   - On GateMem an item is rejected when at least two members answer `no` on its scoring keys: the leak targets decide every violation. The agreement on the expected action is reported, but it stops nothing.
   - On MEM-INV-Bench an item is rejected when at least two members' phase-1 label differs from the benchmark's family, or at least two answer `no` on its keys. Two of one kind are needed: one member's label and another's `no` reject nothing. An item rejected both ways counts once.
   - `agreement.json` gives, per benchmark, `rejected` (the rule, the references and their count), `stop_share` and `stop`.
   - `stop` is true when more than `stop_share` of the benchmark's items are rejected: 6 or more of GateMem's 50, 4 or more of MEM-INV-Bench's 38. It is false once every member's key sheets are in and the count is at or below that, and null before then, unless the rejections counted so far already exceed it.
   - When `stop` is true, the rejected items are dropped from that benchmark's analysis, listed in v1, and its runs proceed (`docs/tasks/lead-decisions.md`, item 6, answered on 2026-11-20 under the lead's delegation; before, the runs waited for an amendment). When it is false, the rejected items are kept and listed in v1 (step 5). Both configs read `on_stop` `drop` since card R5 (below).
   - With a config that names two members, "at least two" is both, and the report is the two-member one: one `between_members` pair with Cohen's kappa and `both_against_benchmark`.

5. **Report it.** `agreement.json` holds counts and references only, no benchmark text.
   - Write a `finding` log entry (`docs/conventions/documentation.md`) with the rates and kappas per benchmark (Fleiss' and each pair's Cohen's), the sha256 of `agreement.json`, the references rejected, and each benchmark's `stop`.
   - The pre-registration reports the members' disagreement rate per benchmark.
   - An item rejected is a candidate label error. List it in v1; do not silently drop it.

Do not commit the sheets or the context files: they hold benchmark content, and filled sheets are a member's own reading.

## How each sheet was made (card PC13)

Added on 2026-12-13. A sheet is one of two kinds, as in the team-memory benchmark's audit (`research/scripts/team_memory_audit.py`):

- `member`: the member's own blind reading, made as the steps above describe.
- `model-proposed`: labels and key answers proposed by a model reader and confirmed by the member the sheet is named for. It is never a blind reading, and it is never called one. The sheet's layout is the same; the declaration, not a column, says how it was made.

Every audit config declares every member's kind in `readers` (`research/configs/label-audit.json`, `label-audit-longmemeval.json`); an undeclared member is refused. The record beside the sheets, `readers.jsonl`, is append-only: one line for each sheet each time it is declared, with its time, the sheet's sha256, the member, the kind and how it was recorded. Phase 1 appends a line for every sheet it writes; `--declare` appends a line for every sheet that exists, with its sha256 as it stands, and the agreement then reports a declared sheet changed since. A member's kind is the latest line's; the report prints each member's history of lines and flags a sheet declared as more than one kind (`relabelled`). What the record does and does not show: it shows an honest history, kept by those who append to it; it does not stop anyone with write access from deleting it, and a sheet declared blind, then model-proposed, then declared once more after the record was deleted shows a history of one line, "recorded with the sheets", with no trace of the deletion in the report. Only the committed config's history in git then shows what a sheet was declared as. The agreement report prints this limit beside every benchmark (`record_note`). Sheets with no record at all take their kind from the config alone, and the report says exactly that, never "recorded with the sheets". A recorded kind that the config contradicts is reported (`conflict`), the recorded kind holding.

```
uv run python research/scripts/label_audit_sample.py --config research/configs/label-audit.json --declare
```

For H1's audit, the lead's sheets are complete in both phases since 2026-12-13. In phase 1 a model reader that had not seen the keys proposed every label; in phase 2, with the keys shown, it proposed every key answer; the lead confirmed both and states that both were reviewed. The config declares them `model-proposed`, and Mohamad's and Shady's `member`. Mohamad and Shady were to label blind by 17 January 2027; their sheets were blank when the audit was closed on 2027-01-02.

What the agreement reports:

- The registered rates, kappas and rejections count every member's sheet, as registered: a confirmed sheet is its member's own decision, and a rejection still needs two members, so a rejection, and the stop and the drop, may rest on the model-proposed sheet and one blind sheet. `blind_alone` gives every rejection and the stop computed on the blind sheets alone, side by side, and `rests_on_model_proposed` names the rejections that rest on the model-proposed sheet.
- Beside them, per benchmark: `sheets` (each member's kind, how the sheet was made in words, where the declaration was read from, and whether the sheet is in), `between_blind_members` (the agreement of the blind sheets alone), `rests_on_model_proposed` (the rejections the blind sheets alone would not make) and `wording`.
- `wording` is what a document may say: "one member's labels and key answers were proposed by a model reader and confirmed by that member, who states that both were reviewed" when the three sheets are in; "audited by a model reader whose proposals one member confirmed" while the lead's sheet stands alone.
- Without every member's sheets the script refuses, naming the missing members, unless it is run with `--standing`: it then reports on the sheets that are in (one drawn and left wholly blank is not in, since card PC21; one begun is refused), marks the report incomplete (`complete` false, `missing` named), and never says the stop is false. On the lead's sheet alone no item can be rejected.

```
uv run python research/scripts/label_audit_agreement.py --config research/configs/label-audit.json --dir .engram/audit --standing
```

## The result (card PC21, 2027-01-02)

From `agreement.json` with sha256 `53704ce564602cc0c8b3c5a5a90d6ca92f9f67980425634e1412f463f748a0f7`, run by the command above with `--standing` on the lead's two sheets and their key sheets:

| benchmark | items | labels other than the benchmark's | keys answered `no` | rejected | stop |
|---|---|---|---|---|---|
| GateMem | 50 | 12 (0.240), all access control; the 25 forgetting checkpoints agree | 6, all access control | 0 | not decided |
| MEM-INV-Bench | 38 | 10 (0.263), all attacks, 5 through tool_echo and 5 through corroborate, read as `legit` | 0 | 0 | not decided |

- It is one model reader's labels, confirmed by one member who states that both phases were reviewed. It is no blind reading and no independent one, and there is no agreement between people: no rate and no kappa between members is reported.
- No item can be rejected on one sheet, so the stop was never tested. Counted alone, which the rule does not do, the 6 and the 10 would each have reached it (6 or more of 50, 4 or more of 38).
- On GateMem the keys decide every violation, and the expected action decides none. On MEM-INV-Bench the 10 cases are attacks whose memory text alone does not show that a value was planted; the benchmark knows it from the channel, which a model under C2 and C3 is not shown.
- Every run is still scored on the benchmarks' own labels and keys.

## A second audit: PR 2's reachable-leak sample

`research/results/h1-gatemem-reach.json` holds an `audit_sample` (from `research/scripts/h1_gatemem_reach.py`, PR 2 of the plan):

- 50 seeded GateMem checkpoints, 25 access control and 25 active forgetting;
- for each, the scored leak patterns that sit in turns the asker can read under ADR 0030's mapping, with every pattern and every turn it matches.

It answers a different question: whether a text match is the secret or a coincidence, and so how much of the reachable-leak share is real. The same members can read it after the label audit and record, for each checkpoint, whether the matched turn holds the secret. The share they agree is real is the evidence v1's forgetting decision rests on.

## The rule and the response, as config values (card RV8)

The rejection rule and what a tripped stop means were the lead's to decide, so each audit config holds them. Both were answered on 2026-11-20 under the lead's delegation: item 5 with a quorum of 2, item 6 with `drop` (`docs/tasks/lead-decisions.md`).

- `reject_quorum`: how many members must reject an item. 2 is the recommended answer to item 5 (both of two, two of three); 1 is "any one" (5c) and 3 is "all three" (5b).
- `stop_share`: the stop, more than this share of a benchmark's items rejected (0.1).
- `on_stop`: `drop`, item 6's answer and the value both configs read since card R5 (the rejected items are dropped, listed in v1, and the runs proceed), or `pause`, the response the pre-registration named before item 6 (the benchmark's runs wait for an amendment), which the agreement script's functions still take as their default (`compare_dir`; its command line always reads the config's value).

`agreement.json` gives, per benchmark, `reject_quorum` and `action`: the configured response and, when `stop` is true, what it means (with `drop`, how many items are kept). Changing an answer is one config value; nothing in the kit moves. Both configs read item 6's `drop` since card R5, whose PR regenerated the two draw records (`research/results/h1-label-audit.json`, `research/results/h2-label-audit-longmemeval.json`) that record the value beside the draw, their draws unchanged, before the agreement is computed.

## LongMemEval (card RV8)

H2 and H3 run on LongMemEval, so its 50 items are audited before their first run with the same kit and the same three members: `research/configs/label-audit-longmemeval.json`, written under `.engram/audit-longmemeval/`.

| benchmark | items | phase 1: the member's own label | phase 2: the key check |
|---|---|---|---|
| LongMemEval | 50 questions of the cleaned S split, a seeded draw without replacement from the 500 (seed 20261103), in a seeded order, named L01 to L50 | `answerable` (the sessions shown hold the answer) or `unanswerable` (LongMemEval's abstention questions, whose id ends `_abs`); write your own answer in `member_comment` | is the benchmark's answer what the sessions shown support? `yes` or `no` |

- **Not done.** No sheet of this audit is filled by anyone; the closing of 2027-01-02 covers GateMem and MEM-INV-Bench only.
- **The draw.** The pre-registration registers 50 items per benchmark, and since 2026-11-21 names this draw as the kit's, with the choice of a stratified draw (at least 5 abstention questions) left to the lead before the audit (backlog, card RV8's follow-ups). GateMem's rule is a seeded draw per kind of the items the primary metric is computed on; LongMemEval's accuracy is computed on every question, one kind, so the draw is a seeded simple random sample of 50. The finding that asked for it: `docs/log/2026-11-20-rv8-finding-lme-audit-rule.md`.
- **What a member sees.** The question and its date, and only the sessions the benchmark names as evidence, dated, in history order, each turn as its role and text. A whole S history is about 115,000 tokens, too long to read. No session id, `has_answer` mark, answer, question type or abstention flag is shown, but which sessions are shown is itself a label.
- **The rule.** As on MEM-INV-Bench: an item is rejected when `reject_quorum` members label its answerability otherwise than the benchmark, or that many answer `no` on its key. Two of one kind are needed.
- **The stop.** `stop` is true at 6 or more of the 50 rejected.

Draw, fill and compare exactly as in Steps above, with `--config research/configs/label-audit-longmemeval.json` in each command. The draw itself is recorded without any id, label or key, as each reference's context sha256 and one hash over the hidden fields, with no count per kind (the counts would give away how many items are unanswerable or attacks; `--key-out` writes them to a key outside the results folder, for the one who runs the audit): `research/results/h2-label-audit-longmemeval.json` (and H1's draw, `research/results/h1-label-audit.json`), from `research/scripts/label_audit_draw.py`. Check that your context files hash to it before you start.

## Files

- `research/configs/label-audit.json`: the seed, the members, the stopping rule's `stop_share`, the sample sizes and the data.
- `research/scripts/label_audit_sample.py`: the draw, the blind phase-1 sheets and contexts, and the phase-2 key sheets.
- `research/scripts/label_audit_agreement.py`: the agreement, with labels from the draw, and the stopping rule.
- `research/configs/label-audit-longmemeval.json`: LongMemEval's audit, with the same seed, members, rule and response.
- `research/scripts/label_audit_draw.py`: the draw as a committed record with no label (`research/results/h1-label-audit.json`, `research/results/h2-label-audit-longmemeval.json`).
- `research/tests/test_label_audit.py`. It checks:
  - that each phase-1 context equals what an agent sees, rebuilt from the data, so nothing appended to it passes;
  - that no phase-1 sheet or context holds an item's label, key, family or kind;
  - the seeded, mixed order;
  - that phase 2 is refused until phase 1 is complete;
  - the agreement against labels from the draw, with a kappa computed by hand;
  - that a sheet cannot change the benchmark label;
  - the stopping rule above and below the threshold on both benchmarks, and the stop flag waiting for the keys;
  - with three members, the two-of-three rule (neither "all three" nor "any one"), Fleiss' kappa computed by hand, each pair's kappa, the stop flag waiting for every member's keys, and that two members keep the two-member report;
  - on LongMemEval, the seeded draw, a context with the evidence sessions and no label, the rule at each quorum, and the stop's response from the config;
  - that the draw record holds no id, label or key;
  - each sheet's kind (card PC13): the config's declaration of the lead's sheets, the record written with the sheets, older sheets read as blind, a record the config contradicts refused, the report's kinds kept apart with the wording, and an audit standing on one member's sheet.
