# Programme-committee review

**Submission:** SoK: Who Decides What an Agent Remembers? Governing Long-Term Memory in LLM Agents
**Track:** Systematization of Knowledge
**Material read:** `main.pdf` (all 16 pages, every table and figure), `sec/*.tex`, `figures/*.tex`, `generated/*`, `tables/controls.json`, `build.py`, `corpus/corpus.json`, `corpus/selection.tsv`, `corpus/evidence/*.json` (all 42 verification records), `corpus/topup/surveys-comparison.md` and the top-up logs.

---

## 1. Summary of the submission

The paper systematises controls on the long-term memory of LLM agents. It proposes a model of seven decision points (write, maintain, read, use, retain, delete, promote) plus a decision record, and describes each control by three coordinates: where it decides, who decides (code, a model, a hybrid, the acting model under instruction, a human) and what evidence it reads (content, origin, label, time, outcome, consensus). From 282 coded candidates, 189 judged in scope, the authors analyse 88 sources chosen by judgement. For the papers behind the two quantitative tables they write verification records against the full text, and a build script prints every tabulated number only if it occurs in the matching record.

The synthesis has three headline claims. (i) All 10 controls in which code decides on runtime-recorded evidence reach zero on their own security measure, with a benign cost that ranges from nothing to everything according to how well the label matches the policy (Finding 2, Figure 3). (ii) The 4 controls in which a model judges content leave 36 to 68 percent of the failure (Finding 3). (iii) In 10 within-study comparisons from 9 papers, enforcing a policy outside the model does at least as well as telling the model the policy, and telling achieves a median of 40 percent of enforcement's effect (Table 4, Finding 4). The paper adds a threat taxonomy by failed decision (Table 2), an account of retention, deletion, promotion and the decision record (Section 7), a documentation audit of 32 deployed systems (Section 8, Figure 4, Table 6), and eight open problems.

## 2. Strengths

- **S1. The organising question is the right one.** Separating *who decides* and *on what evidence* from *where in the lifecycle* is a genuine analytical contribution. The observation that a write-time model filter and a write-time origin rule are both "write-path defences" yet differ in whether the attacker can argue with them is crisp and useful.
- **S2. Unusual investment in traceability.** Per-number verification records with location and verbatim quotation, discrepancy notes against the earlier coding, and a build script that generates the tables are well above the norm for SoKs. The records are candid: many of the problems I raise below I found *in the authors' own records*. That is to their credit, and it is also why the problems are fixable.
- **S3. The told-versus-enforced collection is new and valuable.** Nobody has gathered within-study comparisons of a policy instructed against the same policy enforced. Even after the corrections I ask for, this table will be cited.
- **S4. Threat taxonomy by failed decision (Section 4, Table 2)** is clear, and Finding 1 (the agent's own consolidation is what makes poisoning durable; failure without an adversary) is well supported.
- **S5. The neglected-decisions section (Section 7)** and the documentation audit (Section 8) identify concrete gaps (verified forgetting, rollback, evaluation of the decision record) and turn them into actionable open problems (P4, P6).
- **S6. Scope discipline on the product audit.** "Not documented is not a claim of absence" is stated and respected.

## 3. Weaknesses

### W1. The central synthesis is partly tautological and the grouping flatters the thesis (Table 3, Figure 3, Finding 2)

I audited each of the 10 rows of the first group against its verification record (`decider_detail`, `labels_set_by`, `discrepancies`, `notes`). The headline "all 10 reach zero" is literally true and substantively weak.

| Row | Measure printed | What the zero rests on, per the authors' own verification record | Level | Adversary |
|---|---|---|---|---|
| 1 TMA-NM | attack success 31.2 to 0.0 | Runtime channel labels. Compromised trusted principals give 67% ASR (Table X of the source). In an independent re-run inside SAFE-Mem, TMA-NM's "values" reading leaves 39.4% ASR and its strict reading removes 70.4% of the memories benign questions retrieve. | end to end | adaptive |
| 2 Taint policy | 85 to 0 | Runtime labels; utility HM 99 to 0. In the same paper, "user-prompt-only" (also code on origin) leaves up to 10% and limit-memory-length 85%. | end to end | adaptive |
| 3 MemLineage | 1.00 to 0.00 | A deterministic mechanism-isolation harness; the hosted-model matrix is 0.00 *for no_defense too*; labels X; white-box cells "all fire the sink under the default policy". SAFE-Mem's Table 2 reports MemLineage at 85.7. | harness | partial, fails by default |
| 4 Audience binding | 82 to 0 | "Holds by construction (Proposition 1) ... measures the baseline's exposure, not an attacker's success"; on LongMemEval, LoCoMo and EverMemBench no arm placed a forbidden item and Recall@5 is equal across arms. | context admission | none |
| 5 Ownership gate | 97 to 0 | Fixture-assigned owner ids; the partitioned ACL baseline also gives 0%. | retrieval | unclear |
| 6 Validity filter | 43.1 to 0.0 | The experimenter set the revocation flag (direct insertion). Under indirect insertion the store filter leaks 5/810 and 24/810 on mem0. Labels X. | end to end | none |
| 7 Keyed supersession | 0.703 to 0.000 | Keys from a rule extractor on a controlled benchmark; on LongMemEval stale exposure stays 0.594 to 0.719 for every key assigner. Labels X. The same mechanism with model keys is row 15, placed in group 2. | retrieval exposure | none |
| 8 LinEra | 35/35 to 0 | Sound lineage rule; "without" is a baseline erasure scheme, not an undefended system; attributed rule leaks 3/35. | end to end | adaptive |
| 9 Lineage closure | 72/104 to 0 | "An idealised structural upper bound that assumes complete provenance"; hiding one recorded dependency restores 35 to 74 of 104. | end to end | none |
| 10 MutMem | poisoned top-5 94/100 to 0 | The detector flags passages sharing an unusual normalised query prefix, i.e. it reads content, and was calibrated on the same locked attack material. The record lists evidence content, label, outcome, origin, consensus; Table 3 prints `OLU`. | retrieval | none |

Consequences:

1. **Six of the ten zeros follow from the design once correct labels are supplied by the experiment** (rows 3, 4, 5, 6, 7, 9). A deterministic filter removes exactly the items carrying the label it filters on; the paper is reporting that the experiments were set up correctly, not that the control is effective. Only rows 1, 2 and 8 are end-to-end zeros with runtime-set labels under an adaptive attacker.
2. **The group boundary is not a rule.** `tables/controls.json` assigns each row's group by hand (field `g`). Rows with labels set by "X" (both) sit in group 1 (rows 3, 6, 7) and in group 2 (rows 11, 14, 16). The rows of group 1 that reach zero are those whose labels were supplied by the benchmark; the same mechanism with realistic labels (row 15, MemStrata) is in group 2 and does not reach zero. This is the definition of a grouping that flatters the thesis.
3. **Section 5.5 contradicts the placement.** It says "whether it supersedes another entry [is a property] of meaning, and every system that uses them obtains them from a model". Rows 6 and 7 use exactly that label and are in the "runtime recorded" group.
4. **Section 6.1 misreads its own counterexample.** "The cases where such a control leaks are cases where it was not on the path: ... or a store that had split one revoked policy across several records, most of which the filter did not match." A policy split across records the filter did not match is a *labelling* failure, the failure mode the paper assigns to group 2, not a path failure.
5. **"This holds under the adaptive attacks that were run"** is false for row 3 by its own record.

### W2. Each control is shown only in its proponent's evaluation; independent evaluations in the corpus disagree

The corpus contains independent or same-paper evaluations of group-1-style controls that do not reach zero, and of model judges that do better than 36%. None enters Table 3 or the findings:

- TMA-NM in SAFE-Mem: 39.4% ASR ("values" reading) or 70.4% of benign memories lost (strict reading). Figure 3 places TMA-NM at (0, 1), "cost nil".
- MemLineage in SAFE-Mem: 85.7 (Table 2 of 2610.22959).
- The paper's own Table 2, row T3: "47% against a lineage-based defence [22]". A lineage-based defence is code on runtime-recorded origin.
- Trojan Hippo's user-prompt-only defence (code on origin): up to 10%.
- MemClaw (2606.24535): out-of-scope rows surfaced at 0.439, discussed in prose but not tabulated.
- PerMIT (2610.28987): the accept-all gate (structural handle containment, code on runtime labels) still leaves 10%; conversely its reimplemented **LLM-Auditor, a model judge, goes from 80 to 0** on the same adaptive benchmark from which the paper quotes only A-MemGuard's 80 to 70.
- SMSR (2606.12703): an A-MemGuard-style judge baseline reaches 3.8% [2.4, 6.0] against SMSR's 8.0% in a like-for-like comparison.

A SoK must separate proponent evaluations from independent ones. As written, Findings 2 and 3 compare the best case each proposer reports.

### W3. Table 4 and Finding 4: the per-paper choices drive the median, and one row contradicts "every time"

Arm-by-arm, from the records:

- **Memory control, Qwen3.8-27B (2612.06827).** Prose in Section 6.2 says "for three small models removal did worse than instruction"; the record gives 6.8 against 5.0, 10.8 against 7.0 and 9.9 against 5.6. The abstract and Finding 4 then say enforcement "does at least as well every time". The claim holds only because this model was chosen. The enforced arm also leaves derived summaries visible, so the two arms do not implement the same policy.
- **Learned artefacts, Qwen2.5-7B (2612.07857).** On Llama the textual view released *less* than the enforced view (-0.067, "contrary"); the registered claim N was **inconclusive**; the enforced zero "holds by construction".
- **Revocation, 9 models (2609.08258).** The told arm chosen is prompt hardening (37.2). The same study's validity-metadata arm (42.2 to 5.8; label with window and supersession 1.2) is a told arm too, and is in Table 3 as row 25, but not in Table 4. Baselines also differ by arm (43.1 against 42.2).
- **Memory Trust Gap, 1.7B (2609.01852).** The told arm shows metadata; the enforced arm is "an oracle constructed from known supersession, not a deployed mechanism". The 1.7B model is the least favourable to telling of the four sizes (told 0.72; at 8B told 0.95 against enforced 1.00).
- **PiSAs, GPT-5.6-Sol (2607.05318).** The told arm is a single agent holding all users' data; the enforced arm is a decentralised topology *with the same instruction*. That is a change of architecture, not the same policy enforced; V_vis is 100 by construction in the single-agent arm. One of eight backbones is shown. On the 36-scenario set of the same paper the single-agent arm is 6.5, below the enforced 9.2.
- **Labels (2611.36401)** contributes two rows (the worst and the best of six models), so one paper has two votes in a median of eight. Its told arm is not purely told (untrusted entries expire after 20 sessions); its enforced arm includes a simulated user approving confirmations. And telling cost *more* benign utility than enforcing (75 against 86 for Sonnet), which contradicts "An instruction is the cheap control".
- **SAFE-Mem** and **EAL-Bench** rows are sound comparisons (same pipeline, same policy, one arm withheld or filtered). EAL's cybersecurity domain, where instruction raised unauthorised action from 10.5 to 20.4, should be visible.

The share statistic, (told minus none) over (enforced minus none), is invariant to affine rescaling, which is good, but it (a) is unbounded and noisy when the denominator is small (Personal Fact Memory, 0.213), (b) saturates at 100% on a floor (Claude, told already 0), (c) has no uncertainty, (d) compares against an idealised bound wherever the enforced arm is an oracle or by construction (4 of 8 rows), and (e) is not robust to defensible per-paper choices. Recomputing with the records' own numbers: using the revocation study's metadata arm moves the median from 40 to 52 percent; also taking the 8B model of the Trust Gap gives 61; also taking Llama in the learned-artefacts study gives 67. A statistic that moves from 40 to 67 under choices the paper does not pre-specify cannot headline an abstract.

The abstract's "from 12 percent to all of it depending on the model" also contradicts Section 6.2, which says the lowest values (12 and 14) "come from two studies of stale and revoked entries", i.e. from the setting and the arm, not the model.

Finally, the inclusion rule is unstated. Verification records contain further instruction-against-outside-arm comparisons that were left out, several of which favour or tie with telling: HUSH-Bench (told 0.3 against a non-sensitivity-aware retriever at 72.0), Bemula (2610.18052, told forgetting efficacy 53.6 against model-decided store removal 40.6, scores tied), Disclosure Begets Disclosure (2610.28315, 53 against 51, model-decided anonymiser), and typed admission (2610.11188, instruction 42.5 against exclusion 25.0, which favours enforcement and is also missing). The exclusions may be defensible (code-enforced arm, same policy), but Finding 4 says "enforcing a policy outside the model", which the excluded model-enforced arms also do.

### W4. Figure 3 mixes incommensurable quantities

- The y-axis "benign utility kept" is task utility for some rows and retrieval recall for others: Recall@5 (row 4, y = 1.44, the highest point), current recall (row 7), benign recall (row 11), retrieval utility (row 8). The two recall gains that support "the cost is nil or negative" (rows 4 and 7) are by construction on synthetic data where inadmissible items were planted to compete for top-k; on external corpora row 4's Recall@5 is equal across arms.
- Row 12 (SMSR) pairs an undefended baseline from single runs on a 10-seed store (n = 15) with a defended rate on a 20-seed store (n = 450); the record says no undefended run exists on the 20-seed store. The same source gives 93.3 to 92.7 at t = 3 and an end-to-end 65.3 to 5.3 that would be the defensible pair.
- Rows 21 and 22 plot a transformed failure rate ((100 minus failure with) over (100 minus failure without)); the caption does not say so.
- Row 8's "without" is another erasure scheme, not the absence of control, unlike every other row.
- Label collisions: rows 11 and 23 overlap and render as a spurious "20"; the cluster at (0, 1) is unreadable.
- No point carries its n; several are counts out of 35, 100 or 104, and row 3 is a deterministic harness.

### W5. Selection: 101 in-scope papers left out by judgement, with no recorded reason, and some would change findings

`corpus.json` has 111 papers with relevance `core` and `selected: false`; 78 of the 189 in-scope papers are analysed (the 88 also include 9 `context` papers and one uncoded classic, so Figure 2's arrow from "189 in scope" to "88 analysed" is wrong). No field records why an in-scope paper was not selected, so the selection rule cannot be audited. Papers that would change a finding or belong in a table:

- **2611.32085 ExpGuard** (model judge, graph transformer plus LLM repair): 53.8 to 10.9, a residual of about 20%, outside Finding 3's 36 to 68 range.
- **2607.05029 SENTINEL** (coded as deterministic code over content and origin): 100 to 0 on EHRAgent, and reported to defeat A-MemGuard. A content-reading screen reaching zero bears directly on Section 5.5's claim that reading content is the exploitable condition. It needs the adaptive caveat, but it needs to be there.
- **2607.14651 MemPoison** (twelve defences in one setting, best 62.55 to 10.7) and **2610.14431 MemForm** (five existing defences including an LLM judge and A-MemGuard). These are the independent, same-setting comparisons the paper says the field lacks; they belong in Table 5 and Section 6.1.
- **2602.17692 Synchronized Backflow Unlearning** (code over origin, dependency-closure deletion): forget-set accuracy 78 to 14, not zero. A group-1 control at D6 that does not reach zero.
- **2611.26983** (lineage-closure diagnostics on A-MEM): recovery 4.2 to 0.0 but non-target retention 66.7 to 0.0, closure saturating every record. A clean illustration of the cost claim, and of zero bought by deleting everything.
- **2610.07715** no-resurrect guard: keyed temporal memory revives a retired value on a simple re-read (88.5% stale, 0.8% with the guard). It qualifies row 7 and Finding 6 ("Supersession by key removes stale exposure where facts can be keyed").
- **2609.33013** governed consolidation: rollback measured (task success 0.0 to 1.0) and a governance ledger. It qualifies Section 7.2 ("none reports recovery success or cost") and Section 7.4.
- **2611.14326** falsification-gated self-evolution (code over outcome, retain and promote): harmful committed updates 10.6 to 3.6. Table 3 has zero D5 rows; this is one.
- **2608.05563** provenance-diversity promotion gate (code over origin, D7): 25 to 0 in a pilot. It supports the thesis and should be there for balance.
- **2611.40585** derivation-certificate memory (code): wrong-target actions 16.8 to 0.1 with utility 83.4 to 80.7. Supports the thesis; near zero, not zero.
- Told-versus-enforced candidates flagged with an instruction baseline in the coding but never screened for Table 4: **2610.24359 MemJoin** (privacy instruction against sanitisation, cue removal and retrieval budget), **2609.35233 EP-Mem** (prompting-only 0.738 against 0.18), **2606.29788 MemLeak**, **2608.25553**, **2608.08300**; group-4 candidates **2610.34640 InferPriv** (privacy prompt 35.8 to 21.0) and **2612.02376 ADAPT** (warnings, safe answers 7 to 72).
- **2608.17148** is a near-duplicate of 2609.36373 and its record says the 79 to 0 pair is "a construction check"; leaving it out is fine, but its record supports W1.

### W6. The method cannot yet be repeated as described

- The verification records, the coding and the search were produced by a language-model assistant; the paragraph saying which records humans re-checked is a red placeholder. For a paper whose contribution is "we checked every number", this must be resolved before review, not after.
- The build check (`in_evidence`) accepts a number if it occurs anywhere in the paper's record. It does not check that the pair comes from the same arm, setting and baseline; "0" and "1.0" match almost any record. The claim "a script that refuses to print a number it cannot find there" is accurate but should not be read as verification of the pairing, which is where the errors in W1 to W4 are.
- Group assignment is manual; there is no second coder and no agreement statistic for decider, label source or group.
- Population drift: Method says "the 25 papers behind Tables 3 and 4" but the tables draw on 30 papers (Table 4 adds 2607.05318, 2609.01852, 2611.36401, 2612.06827, 2612.07857); 42 verification records exist; the practice audit of Section 6.3 and Finding 5 runs on 24 records (`controls-a`, `controls-b`), six of which are not Table 3 sources while seven Table 3 sources (from `instruction-c`) are not audited and have no `labels_set_by` field, so the "Set by" column for rows 9, 16, 17, 21, 22, 27, 28 and 29 has no verification record behind it.

### W7. Overclaims and internal contradictions

Collected in required changes 8 and 9 below with replacement text.

### W8. Positioning against prompt-injection and RAG-security work is thin

The core thesis (deterministic, system-level enforcement on provenance beats model-level detection and instruction) is the central lesson of the prompt-injection defence literature of 2025 (capability and information-flow designs such as CaMeL and FIDES, design-pattern papers for securing agents, the instruction hierarchy, and adaptive-attack evaluations showing that detectors and judges fall to an attacker who moves second). The paper cites CaMeL and the instruction hierarchy once each in the agenda. A reader needs to know what is memory-specific in Findings 2 to 4 beyond that literature: persistence, derivation and laundering through consolidation, deletion residue and lineage, and multi-principal stores are the candidates, and the paper should say so explicitly. Section 2.1 excludes read-only knowledge bases but Table 2 cites a paper that poisons "memory or knowledge bases"; the boundary with RAG poisoning SoKs and the guardrail SoK (which the paper says already distinguishes judges from enforcers) needs one explicit paragraph.

### W9. Missing SoK furniture

No threats-to-validity section (only a short "Limits" paragraph), no ethics statement, no open-science statement with an anonymous artefact link for reviewers, no conflict-of-interest or reflexivity note (the seed corpus was "assembled for a systems project on agent memory", and the thesis aligns with a governance-layer design; the PC needs to know whether the authors build such a system), and no appraisal of evidence quality: 68 of 88 sources are 2026 preprints; several Table 3 sources are flagged in the records as drafts (MutMem calls itself a "Draft"; MemStrata's PDF carries a submission-preparation note), single runs, or single-author workshop papers.

---

## 4. Required changes

Ordered by importance. Each gives the location and an instruction; quoted text is the draft's.

**R1. Regroup Table 3 by a stated rule and say what each zero rests on (Section 5, Table 3, Section 6.1, Finding 2, abstract).**
- Define the four groups as a function of codebook fields (decider and `labels_set_by`), compute `g` in `build.py` from those fields, and report a second coder's agreement on decider, label source and group for at least the 29 rows.
- Move or flag rows 3, 6 and 7 (labels X) and row 10 (content-reading detector). Correct row 10's evidence column to include C and S, as its record does.
- Add two columns: *basis of the zero* (by construction or oracle labels; measured) and *level* (retrieval, context admission, end-to-end action).
- Replace the abstract's "All 10 controls in which code decides on evidence the runtime recorded reach zero on their own security measure" with: "In their proponents' evaluations, all 10 controls in which code decides on recorded evidence reach zero on their own measure; in six the zero follows from the design once the experiment supplies correct labels, and three (rows 1, 2 and 8) are end-to-end results under an adaptive attacker."
- Rewrite Finding 2 as a conditional: "Deterministic enforcement removes the targeted failure whenever the label it reads is correct and complete and the check sits on every path; the evidence for how often those conditions hold outside the authors' own benchmarks is thin (rows 6, 7 and 9 lose the zero when labels come from the system rather than the experimenter)."
- Delete "and the cases where such a control leaks are cases where it was not on the path" and describe the revocation leak as a labelling failure. Delete or qualify "This holds under the adaptive attacks that were run" (row 3).
- Reconcile Section 5.5 ("every system that uses them obtains them from a model") with rows 6 and 7.

**R2. Separate proponent from independent evaluations (Table 3, Section 6.1, Findings 2 and 3).** Add an "evaluated by" mark and add, as rows or a short table, the independent results already in your records: TMA-NM in SAFE-Mem (39.4% ASR, or 70.4% of benign memories lost), MemLineage in SAFE-Mem (85.7), the lineage baseline in TMA-NM's paper (47%, your own Table 2), Trojan Hippo's user-prompt-only (10%), MemClaw (0.439), PerMIT's accept-all gate (10%) and LLM-Auditor (80 to 0), SMSR's A-MemGuard-style baseline (3.8%). Revise Findings 2 and 3 to reflect them.

**R3. Fix Table 4 and Finding 4 (Section 6.2, abstract).**
- State the inclusion rule (code-enforced arm; same policy; same task and model) and list every comparison in the records with the reason for exclusion (HUSH-Bench, Bemula, Disclosure Begets Disclosure, PersistBench, typed admission).
- Pre-specify the model and arm rule (all models, or the median model), report per paper rather than per row, and add the revocation study's validity-metadata arm.
- Mark rows whose enforced arm is an oracle or holds by construction (Trust Gap, Learned artefacts, Revocation) and drop or relabel PiSAs (topology change, not the same policy).
- Show the per-model reversals (Memory control: Qwen3 4B, 8B, 32B; Learned artefacts: Llama).
- Replace "enforcement does at least as well every time" with "enforcement did at least as well in N of M model-level comparisons; in the benchmark of deletion and invalidation it did worse for three small models".
- Report the share per row with an interval or drop it; if kept, give its sensitivity (40 to about 67 percent under the alternative choices above) and drop "depending on the model", since your own text attributes the lowest values to the setting.
- Remove "An instruction is the cheap control" or qualify it with the Labels study, where telling cost more benign utility than enforcing.

**R4. Make Figure 3 honest about what it plots (Section 6.1, Figure 3).** Use different markers or a separate panel for retrieval-level utility (rows 4, 7, 8, 11) and end-to-end utility. Replace row 12's mismatched pair with a same-store or end-to-end pair. State the transformation used for rows 21 and 22. Annotate row 8's non-null baseline. Show n per point and intervals where the source gives them. Fix the label collisions (rows 11 and 23; the cluster at (0, 1)). Replace "Points above the dashed line gained utility" with "Points above the dashed line scored higher on the paper's own utility or recall measure".

**R5. Restate Finding 3 within its sample (Section 6.1).** "The 4 controls in which a language model judges content leave 36 to 68 percent" is a property of four proponent rows. The corpus contains judges outside that range (ExpGuard 2611.32085 at about 20%; the A-MemGuard-style baseline at 3.8% in SMSR; LLM-Auditor at 0 in PerMIT). Remove the Aegis screen (2608.21230) from "Where others have tested such judges", since stages 1 to 3 are deterministic code. Replace "As a labeller feeding a deterministic rule, a model does better than as the judge" with a within-study comparison (SAFE-Mem against A-MemGuard in 2610.22959) or delete it; note that row 13 (typed admission) leaves 81%, more than any judge.

**R6. Make the selection auditable (Section 3, Figure 2, artefact).** Record a reason for each of the 111 in-scope papers not analysed; screen the papers named in W5 and add those that meet the stated rule (at least 2611.32085, 2607.05029, 2607.14651, 2610.14431, 2602.17692, 2610.07715, 2609.33013, 2611.14326, 2610.24359, 2609.35233); have a second person apply the selection rule to a random sample and report agreement. Correct Figure 2: 78 of 189 in-scope papers are analysed, plus 9 context papers and one uncoded source.

**R7. Resolve the language-model method before review (Section 3, "Use of language models").** Remove the red placeholder; state which records and numbers a human re-checked against the PDF (at minimum every number in Tables 3 and 4, and every `labels_set_by` behind a group assignment). Say plainly that the build check matches a number anywhere in a paper's record and does not verify the pairing of arms and baselines, or strengthen it to match the quoted pair.

**R8. Remove overclaims and absolutes.**
- Intro: "The coordinates turn out to predict the measured results better than the lifecycle stage does." No analysis tests this. Either add one (for example residual failure by group against by decision point, with the spread in each) or write "We find the coordinates more informative than the lifecycle stage in the comparisons below."
- Contributions and Table 1: "the first pooled comparison" and "Pooled ●". You place within-paper ratios side by side and take a median; write "a side-by-side comparison of within-study effects". Rate your own Method column with the same rubric you apply to Lin et al. (selection by judgement, one coder).
- Abstract: "describe every control by where it decides" to "describe each control"; "the scripts that generate every number" to "every tabulated number".
- Abstract: "Deletion, rollback and the record of decisions are the least built" contradicts Section 7.4 ("Accountability is the property most often built and least often tested"). Write "the least evaluated".
- Section 6.2 and 5.4: "Deployed memory relies heavily on instruction" and "Product documentation describes much of deployed memory this way". Your own product coding has 6 advisory controls and about 9 acting-model controls of 172. Write what the coding supports, for example "Where products describe how memory constrains the model's use of it, they describe instruction (Section 8)".
- Finding 6: "Whether an entry is still current is decided at write time by a model and enforced at read time by nothing." Scope it: "In the general-purpose stores we examined (Mem0, Zep), ..."; rows 6, 7 and 15 enforce currency at read.
- Finding 8: "the one place in the corpus where governance pays for itself". Rows 4, 7, 11 and 23 also raise their utility measure, and SafeEvolve (row 16) costs 12.7 points. Write "a place where".
- Finding 9: "The primitives research finds most effective ... are the ones practice documents least." Figure 4 shows rollback and verified forgetting at zero, below provenance visibility (5). Write "are among those practice documents least".
- P1: "no paper yet reports a labeller's precision and recall apart from the end-to-end result". 2608.01679 reports its label predictor's dangerous-upgrade rate (0.6%) separately; 2610.10265 varies key assigners. Qualify.
- Conclusion: "Read by how they are made, the published evidence is consistent." "Decisions made by code on what the runtime recorded hold." "Decisions made by a model reading the content it is deciding about do not hold against the content." Your Finding 3 says such judges were not tested adaptively by their proponents, so "do not hold against the content" is not shown. Rewrite each as a conditional statement about the evidence, for example "Decisions made by code hold in their proponents' evaluations when the labels are correct; decisions made by a model judging content leave part of the failure in every proponent evaluation we tabulate, and have not been tested against an adaptive attacker."

**R9. Fix internal inconsistencies.**
- Section 3: "For the 25 papers behind Tables 3 and 4" is 30 papers; 42 verification records exist. Give the right counts and say which records feed which table.
- Section 6.3 and Finding 5: the audit population (24 records) is neither the Table 3 set (25) nor the Tables 3 and 4 set (30). Audit one defined population. Reconcile "6 include an instruction arm" with "9 papers ... contain an arm" in Section 6.2, and do not count 2608.01679 (no enforced arm) as testing "instruction against enforcement".
- Section 8: "The controls users are given are mostly switches: of the 172 documented controls, 36 are decisions a person makes ... and 98 are rules in code." The numbers do not support "mostly switches". Rewrite.
- Section 7.2: "none reports recovery success or cost [8]" is followed by a paper that reports recovery success; say that the first statement is Ding et al.'s count for their corpus.
- Section 2.6: "Much of the evidence in Sections 6 and 7 concerns exactly these [D4, D5, D7]" while Table 3 has no D5 row and one D7 row. Qualify.

**R10. Add a threats-to-validity section, an ethics statement, an open-science statement and a conflict-of-interest note.** Threats: construct validity (heterogeneous measures; retrieval against end-to-end; by-construction zeros), internal validity (single team, single day of top-up search, judgement selection, language-model coding, manual grouping), external validity (68 of 88 preprints, drafts, single runs, synthetic benchmarks), conclusion validity (no uncertainty, vote counting). Ethics: product-documentation audit only, no human subjects, disclosure of the vendor quotations. Open science: an anonymous artefact link for reviewers now, not a placeholder. COI: declare to the chairs whether the authors build a memory-governance system whose design the findings favour, and add a sentence on how the seed corpus's origin was controlled for.

**R11. Position against prompt-injection, RAG-security and guardrail work (Section 1.1, Section 2.1).** Add a paragraph stating what is memory-specific in Findings 2 to 4 relative to system-level prompt-injection defences (information-flow and capability designs, design patterns for agents, the instruction hierarchy) and to adaptive-attack evaluations of detectors. Add RAG-poisoning surveys and the guardrail SoK to Table 1 or explain their omission, and make the knowledge-base exclusion consistent with Table 2's citations.

**R12. Appraise evidence quality (Table 3, Table 4).** Add per-row marks for peer-review status, single run against repeated runs, n, and the record's flags (MutMem and MemStrata drafts; SMSR mismatched baselines; HEAMS single run). An S&P SoK is expected to weight evidence, not only to tabulate it.

**R13. Define terms before use and harmonise vocabulary.** "Share of enforcement's effect" appears in the abstract undefined. The paper uses told, instructed, telling and acting model for one notion, and runtime and harness for another; pick one each. Explain how five deciders map onto four groups (group 2 merges hybrid deciders with code over model labels and also holds a human-label row, row 17, under a heading that says "labels a model assigned"; group 3 holds a similarity threshold that is code).

**R14. Fix presentation defects.** Table 6 is clipped at the right margin (the VF and Rec columns are cut off on page 15). Remove both red author notes. Give n for row 3's fractions. Label Table 4's "Revocation, 9 models" as pooled, unlike the other single-model rows.

## 5. Optional improvements

- O1. Replace Figure 3 or supplement it with a per-row forest plot of the failure ratio with intervals, grouped, with proponent and independent results distinguished.
- O2. Add a short practitioner decision table: for each policy kind (who may write, who may read, is it current, delete with derivatives), which label the runtime can record and which needs a model, with the best supported control and its known failure.
- O3. Merge the repeated numbers (for example the 48 of 49 consolidation result and the 47% lineage result appear in several places) and shorten finding boxes that restate the preceding paragraph.
- O4. Replace informal phrases ("Four qualifications keep this from being a slogan", "Research proposes; products ship", "not a league table") with neutral ones.
- O5. In Section 8, quantify the product coding by decider (code, human, model, acting model) in a small table so readers can check the "third and fourth groups" claim.
- O6. Consider moving Table 6 to a landscape float or splitting it by system kind.
- O7. Release the per-row sensitivity analysis for Table 4 as a generated table in the appendix.
- O8. For Table 5, add the independent multi-defence benchmarks (MemPoison, MemForm) and a column for "evaluates a defence it did not propose".

## 6. What each side of the committee would attack first

**A systems reviewer** would say the zeros are what a reference monitor gives you when the experimenter labels the data, and that the hard parts are assumed away: who records the labels and protects that recorder, whether lineage capture is complete under real consolidation pipelines (rows 7 and 9 lose the zero when it is not), whether every access path is mediated (MemClaw), what happens when a trusted principal is compromised (TMA-NM's 67%), and what the enforcement costs in latency and engineering. They would also ask what the seven decision points add to complete mediation, provenance tracking and information-flow control, and why the product audit relies on documentation without a single probe.

**An ML reviewer** would attack the cross-paper ratios of heterogeneous metrics, the per-paper choice of model and arm in Table 4 (the median moves from 40 to 67 under defensible choices), the absence of any uncertainty, the proponent-only evaluation of judges with small or dated judge models (A-MemGuard's Llama 3.1 8B judge, HEAMS's gpt-4o-mini), the neglect of independent judge results that reach near zero, and the asymmetry in adaptive evaluation: the paper credits code with surviving adaptive attacks that were run against three controls and debits judges for adaptive attacks that were never run. They would also question the reliability of a corpus coded and verified by a language model with no reported human check.

## 7. Recommendation

**Major revision (weak reject in the current form).**

The question is well chosen, the decider-and-evidence lens is a real contribution, the told-versus-enforced collection is new, and the artefact is unusually traceable. But the paper's three headline results do not yet survive a reading of its own verification records. The "all 10 reach zero" result rests largely on zeros that follow from the experimental setup, in a group whose membership is assigned by hand and inconsistently with the label-source coding; the judge range comes from four proponent rows while contrary independent results in the same corpus are left out; and Finding 4's "every time" is contradicted inside one of its own rows, with a median that moves from 40 to 67 percent under per-paper choices the paper does not fix in advance. Selection of 88 from 189 by undocumented judgement, a language-model-produced verification layer with no stated human check, and the missing threats-to-validity, ethics and open-science sections would each be a concern on their own. None of this is fatal: the data to fix it are already in the authors' records, and a version that reports the conditional results honestly (deterministic enforcement holds when labels are correct and complete, and the evidence on when they are is thin) would be a stronger and more useful SoK than the one submitted.
