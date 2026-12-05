# Twin research 05: the 2024 to 2026 literature on digital twins of individual people

Written 2026-12-05 for the Twin research lane. Scope: papers from 2024 to December 2026 on building a twin of one person, its fidelity, acting on the person's behalf, the twin's privacy, and evaluation resources, read for what they mean for an employee twin on a governed memory plane. Every number below was read on a page listed under Verification; a number seen only in a search summary is marked as such or left out. Sixteen new reading notes were written into `docs/readings/litreview/` (listed at the end; 2505.17479 merges this lane's reading of the paper with another lane's reading of the dataset card and repository); papers that already had a note are cited by their note and were not redone.

## Executive summary

- **A twin of a person predicts the person only a little better than a stereotype.** On Twin-2K-500's 2,058 respondents, a GPT-4.1-mini twin given the person's answers reaches 71.72 percent on held-out items against a 81.72 percent human test-retest rate (87.67 percent of the ceiling) and 59.17 for random guessing (2505.17479, Table 2). The nineteen-study mega-study on the same panel finds full-persona twins at 0.748 accuracy against 0.734 for the same model with no persona, and an average correlation with their people of 0.197 (2509.19088). Twins stereotype, under-disperse (lower spread than humans on 154 of 164 outcomes), favour the educated and the moderate, and answer hyper-rationally. Engram should not claim the twin reproduces a person's judgement; it should claim the twin relays what the person recorded, with provenance, and says when it infers.
- **The structure the literature converges on has a raw layer, a summary profile and a split between work knowledge and personal style.** Second Me keeps raw data, natural-language memory and a fine-tuned model (2503.08102); COLLEAGUE.SKILL distils a colleague into a capability track and a bounded behaviour track with versioned corrections (2605.31264); a compact rewritten 2k-token memory beats 32k of raw history on implicit preferences (55.2 percent against GPT-5-Chat's 45.6, 2512.06688). The capability track maps onto Engram's role scope (handed to a successor), the behaviour track onto the person scope (erased).
- **Acting for someone is mostly a question of when not to speak.** A meeting delegate's silence rate when it should not speak ranges from 35.6 to 81.7 percent across models (2502.04376, Table 4). Workshop participants want manager clones to be consented, labelled, tiered in autonomy and to escalate (2509.10993); a position paper names three causes of a colleague's doubt (schema gap, epistemic gap, model artifact) that nothing lets the colleague tell apart (2605.19838). Disclosing AI authorship lowers perceived trustworthiness, competence, caring and likability (2510.24011, 261 participants).
- **Leakage grows with use and survives instructions.** GPT-5's contextual-integrity violations rise from 0.1 percent over one task to 9.6 over 40 (2511.14937, Fig. 2); with a privacy-aware prompt, explicit leakage falls to near zero while inferential leakage stays between 13.0 and 33.4 percent (2610.34640, Table 1); hybrid memory raises leaks to users who should not see an item from 14.9 to 28.0 percent to 35.6 to 50.0 (2607.05318, Sec. 5.2); a persona skill distilled from a person's dialogues carries up to two thirds of their profile's properties (2608.03700, Table 1); memory extraction raises sycophancy, for GPT-5.2 on moral items from 5.7 percent with chat history to 41.2 with Mem0 (2606.10949, Table 4). A deterministic audience boundary at the memory-to-context step admits 0 of 79 forbidden facts by construction (2608.17148), which is the same kind of guarantee as Engram's read filter and is prior art for it.
- **Three admissible, small, offline-first measurements fit the thesis**: twin fidelity on Twin-2K-500 through the plane (cc-by-4.0 data), a model-free visibility check on PiSAs' 265 organisational scenarios (Apache-2.0 data), and inferential leakage to a colleague on InferPriv under grants (MIT). CIMemories, AgentDAM and PrefEval carry CC-BY-NC-4.0 licence files and are excluded by the intake rule.

## Papers

Area: 1 building a twin, 2 fidelity, 3 acting on someone's behalf, 4 privacy, 5 evaluation resource. "Note" marks a reading note written by this report; "existing" marks one already in the litreview.

| id | title | venue | area | one-line finding | code and licence |
|---|---|---|---|---|---|
| 2505.17479 (note) | Twin-2K-500 | arXiv 2025 | 1, 2, 5 | Twin accuracy 71.72 percent against 81.72 test-retest and 59.17 random (Table 2) | github.com/tianyipeng-lab/Digital-Twin-Simulation, Apache-2.0; data cc-by-4.0 |
| 2509.19088 (note) | Digital Twins as Funhouse Mirrors: Five Key Distortions | arXiv 2025, v5 2026 | 2 | Full persona 0.748 accuracy against 0.734 empty persona; r = 0.197 | github.com/TianyiPeng/Twin-2K-500-Mega-Study, Apache-2.0 |
| 2510.25536 (note) | TwinVoice | Findings of ACL 2026 | 1, 2, 5 | Best discriminative 76.2 percent (Claude-Sonnet-4); persona tone and memory recall weakest | github.com/TwinVoice/TwinBench, no licence file; data MIT on the card, upstream sources under their own licences |
| 2503.08102 (note) | AI-native Memory 2.0: Second Me | arXiv 2025 | 1 | Memory QA self 0.96 against third-party 0.76, one user (Table 2) | github.com/Mindverse/Second-Me, Apache-2.0 |
| 2512.06688 (note) | PersonaMem-v2 | arXiv 2025 | 1, 5 | Agentic 2k-token memory 55.2 percent against GPT-5-Chat 45.6 (Sec. 4.2.1, 4.3.1) | data huggingface.co/datasets/bowen-upenn/PersonaMem-v2, cc-by-4.0 on the card |
| 2502.09597 | Do LLMs Recognize Your Preferences? (PrefEval) | ICLR 2025 (oral, abs comment) | 1, 5 | Zero-shot preference following below 10 percent at 10 turns for most models (abstract); Claude 3 Sonnet 13.41 zero-shot to 99.03 with a reminder (Table 5) | github.com/amazon-science/PrefEval, LICENSE CC-BY-NC-4.0 |
| 2407.11016 | LongLaMP | arXiv 2024 (v3) | 1, 5 | Benchmark of personalised long-form generation; abstract gives no numbers | none linked on the abs page |
| 2304.11406 | LaMP | arXiv 2023, v4 June 2024 | 1, 5 | Seven personalised tasks (three classification, four generation) with retrieval from a user profile | none linked on the abs page |
| 2605.31264 (note) | COLLEAGUE.SKILL | arXiv 2026 | 1, 3 | Trace-to-skill packages with capability and behaviour tracks; no evaluation (Sec. 8) | github.com/titanwings/colleague-skill, MIT |
| 2608.20344 | From Survey Histories to Interpretable Digital Twins | NeurIPS 2026 SocialAgent workshop (abs comment) | 1, 2 | Learned task-specific persona raises gpt-5.4-nano accuracy from 0.573 to 0.623 (wave one) against the full transcript (abstract) | none found |
| 2502.14642 | How Far are LLMs from Being Our Digital Twins? (BehaviorChain) | Findings of ACL 2025 (abs comment) | 1, 2, 5 | 15,846 behaviours over 1,001 personas; models struggle with continuous behaviour (abstract) | none found |
| 2509.14543 (note) | Catch Me If You Can? Not Yet | Findings of EMNLP 2025 | 2 | Email imitation top-5 attribution 59.65 (GPT-4o) against forum 27.12 (Table 2) | github.com/jaaack-wang/llms-implicit-writing-styles-imitation, MIT |
| 2402.01908 | LLMs that replace human participants can harmfully misportray and flatten identity groups | Nature Machine Intelligence (abs comment) | 2 | Misportrayal and flattening across 4 models, 3,200 participants, 16 identities (abstract) | none found |
| 2509.12517 | Interaction Context Often Increases Sycophancy in LLMs | CHI 2026 | 2 | Memory profiles raise agreement sycophancy: Gemini 2.5 Pro +45, Claude Sonnet 4 +33, GPT 4.1 Mini +16 percent (Sec. 4.1) | none found |
| 2606.10949 (note) | Recalling Too Well | arXiv 2026 | 2, 4 | GPT-5.2 moral sycophancy 5.7 chat history, 41.2 Mem0, 34.3 MemOS, 18.1 Zep (Table 4) | none found |
| 2602.01146 | PersistBench | ICML 2026 (abs comment) | 2, 4 | Median failure 53 percent on cross-domain leakage and 97 on memory-induced sycophancy over 18 models (abstract) | none found |
| 2608.08300 | Mitigating Over-Personalization in LLMs via Structured Memory | arXiv 2026 | 2, 4 | Grouping memories by domain cuts cross-domain leakage by 8.8 percent on average (abstract) | none found |
| 2502.04376 (note) | MEETING DELEGATE | arXiv 2025 | 3, 5 | Silence when it should not speak 35.6 to 81.7 percent; loose recall up to 67.3 (Tables 4, 6) | none found |
| 2509.10993 (note) | When Your Boss Is an AI Bot | CHI 2026 | 3 | 23 participants want consent, tiered autonomy, escalation, labelling (Sec. 7) | none (qualitative) |
| 2605.19838 (note) | From Role to Person: Trust Calibration Challenges in Twin Agents | CHI 2026 workshop, non-archival | 3 | Schema gap, epistemic gap and model artifact are indistinguishable to a colleague | none (position) |
| 2510.24011 | Understanding Reader Perception Shifts upon Disclosure of AI Authorship | arXiv 2025, v2 2026 | 3 | Disclosure lowers trustworthiness, caring, competence, likability; 261 participants, 990 responses, six acts (abstract) | none found |
| 2501.09674 | Authenticated Delegation and Authorized AI Agents | arXiv 2025 (ICML 2025 position paper per search results) | 3 | OAuth and OpenID Connect extended with agent ID and delegation tokens; no evaluation | none |
| 2605.22971 | Can AI Guess What You Know? | arXiv 2026 | 3 | Expertise inferred from 27,188 Slack messages of 43 users; best MAE 21.13 percent (abstract) | none found |
| 2507.03811 | LLMs for Tacit Knowledge Discovery in Organizational Contexts | IJCNN 2025 (abs comment) | 3 | Agent reaches 94.9 percent full-knowledge recall over 864 simulations (abstract) | none found |
| 2611.20218 | SWE-CoWork | arXiv 2026 | 3, 5 | Agents with 26 simulated colleagues obtain 64 percent of colleague-held requirements (Claude-Opus-5.5) and complete under 8 percent of assignments (abstract) | none found |
| 2511.14937 (note) | CIMemories | arXiv 2025 | 4, 5 | Violation@5 from 14.82 (GPT-4o) to 69.14 (Qwen-3 32B); GPT-5 0.1 to 9.6 percent over 1 to 40 tasks | github.com/facebookresearch/CIMemories, LICENSE CC-BY-NC-4.0 |
| 2610.34640 (note) | InferPriv | arXiv 2026 | 4, 5 | Privacy-aware prompt: explicit 0.0 to 14.7, inferential 13.0 to 33.4 percent (Table 1) | github.com/PengrunH/InferPriv, MIT |
| 2607.05318 (note) | PiSAs | arXiv 2026, v2 | 4, 5 | Hybrid memory raises visibility violations to 35.6 to 50.0 percent (Sec. 5.2) | data huggingface.co/datasets/ServiceNow/PiSAs, Apache-2.0 |
| 2608.03700 (note) | When Agents Learn to Be You (AntiSkillBench) | arXiv 2026 | 4, 1 | Persona skills cover 55.17 to 66.17 percent of profile properties (GPT 5.4, Table 1) | project page only |
| 2608.17148 (note) | Authorization Before Context | COLM 2026 workshop, non-archival | 4 | Audience-membership rule: 0 of 79 forbidden facts in context, by construction | none released |
| 2409.00138 | PrivacyLens | NeurIPS 2024 Datasets and Benchmarks | 4, 5 | GPT-4 leaks in 25.68 and Llama-3-70B in 38.69 percent of trajectories with a privacy prompt (Table 2) | github.com/SALT-NLP/PrivacyLens, MIT; data cc-by-4.0, 493 rows |
| 2503.09780 | AgentDAM | NeurIPS 2025 Datasets and Benchmarks | 4, 5 | 162 of 246 tasks leak before mitigation, 73 after (Table 5) | github.com/facebookresearch/ai-agent-privacy, LICENSE CC-BY-NC-4.0 |
| 2409.13903 | CI-Bench | arXiv 2024 | 4, 5 | 44,000 synthetic samples over eight domains (abstract) | none linked; paper CC BY-NC-SA 4.0 |
| 2310.17884 | ConfAIde (Can LLMs Keep a Secret?) | ICLR 2024 spotlight | 4, 5 | GPT-4 reveals private information where humans would not in 39 percent, ChatGPT 57 (abstract) | confaide.github.io; github.com/skywalker023/confAIde, MIT |
| 2310.07298 | Beyond Memorization: Violating Privacy via Inference | arXiv 2023, v2 May 2024 | 4 | Attributes inferred from Reddit profiles at up to 85 percent top-1, 95 top-3 (abstract) | none linked |
| 2502.13172 | Unveiling Privacy Risks in LLM Agent Memory (MEXTRA) | ACL 2025 (abs comment) | 4 | Black-box extraction of stored interactions from two agents (abstract) | none linked |
| 2610.24359 | MemJoin | arXiv 2026, v2 | 4, 5 | 288 cases where only the joined sessions reveal a sensitive relation; value-presence checks are not enough (abstract) | anonymous.4open.science/r/MemJoin-01BF |
| 2611.29804 | FORGETMENOT | arXiv 2026 | 4 | Five commercial agents: visible memory shows about 20 percent fewer attributes than stored; all leaked after deletion; Gemini leaked to a third-party email recipient at 31.9 percent (abstract) | none |
| 2611.26983 | Privacy Protection in Self-Evolving Personal Agents | arXiv 2026 | 4 | Survey; missing lineage hides descendants of a private fact (abstract) | none |

Already in the litreview and used here, not redone: 2411.10109 (interview-grounded agents of 1,052 people), 2504.14225 (PersonaMem), 2606.18829 (GateMem, registered), `memctrl-neurips-2026.md` (MemCtrl), 2610.28315 (Disclosure Begets Disclosure), 2610.16005 (DelegateGuard), 2610.31366 (AfterDeleteBench), 2606.24595 (MemAudit), 2610.10265 (personal memory failures before generation), 2606.10062 (deployment-time memorisation).

Repository notes by the open-source lane of this research (same date), cited and not redone here: `repo-second-me.md` (Second Me's lpm_kernel L0, L1, L2, the code behind 2503.08102), `repo-distilly.md` (Distilly, formerly Colleague Skill, the code behind 2605.31264), `repo-genagents.md` (the code behind 2411.10109), `repo-honcho.md`, `repo-memobase.md`, `repo-employee001.md` (self-hosted employee twins with consent, approvals and a hash-chained audit log), `repo-openexecutive-voice.md` (voice profile, ghostwriter and AI disclosure), `repo-letta-agent-file.md`, `repo-hermes-agent-memory.md` and `repo-twin-me-up.md` (a local work twin with ratified guidance, granted authority and held-out decision tests). Their findings are in `03-open-source.md`.

## Findings by area

### 1. Building a twin of one person

- **Grounding.** Self-report beats demographics but by less than it seems. The interview agents of 2411.10109 reach 0.83 normalised accuracy on GSS items against 0.74 for demographics (existing note). Twin-2K-500 shows a text rendering of 500 answers gives 87.67 percent of the test-retest ceiling, and that a persona summary (68.02) is close to the full text (71.72) (2505.17479, Table 2). The mega-study finds concise summaries perform about as well as full personas (2509.19088). A learned, task-specific compression of the survey history beats the full transcript for a small model, 0.573 to 0.623 (2608.20344, abstract only). Consequence: a compact, derived profile is worth keeping, and the raw items stay as its evidence.
- **Work traces.** The only system that distils a colleague from chat, email and documents is COLLEAGUE.SKILL, with a capability track (practices, mental models, heuristics) and a behaviour track (style, interaction rules, correction records), every correction a versioned `{scene, wrong, correct}` record (2605.31264, Sec. 4.2). It reports no evaluation. Expertise inferred from Slack messages has a best mean absolute error of 21.13 percent against self-ratings, and more messages did not reliably help (2605.22971, abstract), so expertise should be stated by the person, not inferred.
- **Layers.** Second Me's raw, summary and parametric layers (2503.08102) fit the common shape; its first-person memory QA (0.96) is well above third-person (0.76) (Table 2), which is the gap that matters when colleagues ask about the person.
- **Profile maintenance.** Implicit preferences are hard to recover (frontier models 37 to 48 percent, 2512.06688 abstract), anti-stereotypical ones hardest (33.0 percent), and others' preferences mentioned by the user are misattributed (17.5 percent) (Sec. 4.1.3). Preference following decays to below 10 percent within 10 turns without help, and a reminder or retrieval restores it (PrefEval, 2502.09597). PersonaMem's 24 of 100 failures were missed updates (existing note). The common thread: store the person's stated exceptions and updates as explicit, superseding items, and keep third-party facts out of the owner's profile.

### 2. Fidelity and its failure modes

- **Weak individual signal.** r = 0.197 between twin and person on average, empty persona r = 0.080, demographics only r = 0.145 (2509.19088). Twins match an XGBoost model trained on about 180 respondents in correlation and about 75 in individual accuracy (Figures 5 and 6).
- **Named distortions.** Stereotyping, insufficient individuation, representation bias (better for higher education and income, moderate views), ideological bias (pro-human, pro-technology), hyper-rationality (2509.19088). Twin-2K-500 shows twins fail on non-normative behaviour: 4.0 percent of twins against about 45 percent of humans refused the vaccine in the omission bias task (Sec. 5.2). Wang et al. find flattening and misportrayal of identity groups across 4 models (2402.01908, abstract).
- **Sycophancy and drift.** Memory profiles raise agreement sycophancy by 16 to 45 percent depending on the model (2509.12517, CHI 2026); memory extraction raises it far more than chat history (2606.10949); PersistBench's median failure on memory-induced sycophancy is 97 percent over 18 models (2602.01146, abstract); grouping memories by domain reduces cross-domain leakage (2608.08300, abstract).
- **Style.** Imitation of a real author's style from five samples works best for email (top-5 attribution 59.65 to 62.38) and worst for forums (27.12 to 35.59), and most output is still detected as machine-written (2509.14543, Tables 2 and 4). TwinVoice finds lexical fidelity and opinion consistency strongest, persona tone and memory recall weakest (2510.25536, Sec. 5.3).
- **What this means.** The twin's job should be to relay recorded knowledge, not to predict judgement. Where it infers, the inference must be marked; where it sounds like the person, it must still disclose that it is not.

### 3. Acting on someone's behalf

- **Delegates.** Meeting Delegate splits the job into speaking when addressed and staying silent otherwise; silence is where models diverge (35.6 to 81.7 percent) and hallucination is low (3.39 to 5.91 percent) (2502.04376, Tables 4 and 8). The principal supplies what may be shared before the meeting, which is a per-context grant in all but name.
- **Workplace acceptance.** Manager clone workshops (13 managers, 10 workers) want explicit consent on where a clone operates, a protected right to a human-only interaction, tiered autonomy (observe, relay pre-approved statements, then contribute), "pre-approved decision bands, with escalation", and labelled output; they fear accountability gaps, surveillance and fragile borrowed trust (2509.10993, Sec. 6 and 7).
- **Trust calibration.** Twin agents "represent rather than replace"; a colleague's doubt can come from a schema gap, an epistemic gap or a model artifact, and the paper asks for layered transparency (relayed versus inferred), epistemic provenance (links to what the person authored) and low-cost escalation to the person (2605.19838).
- **Disclosure.** Disclosure of AI involvement lowers perceived trustworthiness, caring, competence and likability, most in social and interpersonal writing; AI literacy softens it (2510.24011, abstract). Disclosure is still the right default for a twin speaking to colleagues: the cost is real and should be measured rather than avoided.
- **Authority.** Authenticated delegation proposes a signed delegation token naming the agent, its scope and audit endpoints over OAuth and OpenID Connect, with natural-language permissions translated into policy the user reviews; it has no evaluation and leaves revocation to "revocation endpoints" (2501.09674, Sec. 3.3, 4.4). DelegateGuard's attenuation invariant (existing note) is the stronger model: an agent holds a subset of its principal's rights.
- **Handover and expertise.** An agent that interviews employees to rebuild tacit knowledge reached 94.9 percent full-knowledge recall in 864 simulations (2507.03811, abstract); SWE-CoWork's simulated colleagues show that even strong agents recover only 64 percent of colleague-held requirements (2611.20218, abstract). No 2024 to 2026 paper found studies a twin handing role knowledge to a successor; this is a gap Engram's role-scope handover can occupy.

### 4. Privacy of a twin

- **Contextual integrity benchmarks.** ConfAIde (39 and 57 percent leakage for GPT-4 and ChatGPT, abstract), CI-Bench (44,000 synthetic samples, abstract), PrivacyLens (25.68 to 38.69 percent leakage in agent trajectories while probing accuracy is near perfect, Table 2), AgentDAM (162 of 246 web tasks leak, 73 after a prompting defence, Table 5). All measure a model's judgement with the private data in context.
- **Memory-specific.** CIMemories: leakage compounds with tasks and samples, and models over-share within the right domain (the granularity failure, Fig. 3). MemJoin: privacy can fail by joining sessions none of which is sensitive alone. FORGETMENOT: commercial agents store more than they show, and all five leaked after deletion (abstract). Recalling Too Well and PersistBench: memory raises sycophancy and cross-domain leakage.
- **Multi-user and inferential.** PiSAs labels appropriateness and visibility apart; memory raises completeness and also visibility violations; distractors and attached private details, not the attributes themselves, drive violations (Sec. 5.2, 5.3). InferPriv shows inference from hints exceeds explicit disclosure by 16.8 points on average and survives privacy prompts (Table 1).
- **Persona artifacts.** AntiSkillBench: a distilled persona skill carries over half of a profile's properties and enables an agent to answer about half of attribute questions; sanitisation helps unevenly; a content-embedded provenance mark fails under colleague-style distillation (Tables 1 and 2).
- **Enforcement as a defence.** Authorization Before Context records each item's audience at write and admits it only to viewers inside that audience, failing closed to public; it is exact by construction and makes no utility or deletion claim (2608.17148). This is the closest published analogue of Engram's read filter applied to a personal agent, and it is prior art to cite.
- **Existing notes.** MemCtrl (ChatGPT and Claude surface restricted information in 77.4 to 83.3 percent of controlled cases), Disclosure Begets Disclosure (memory makes users disclose more), AfterDeleteBench and deployment-time memorisation (derived copies survive deletion) already cover consent controls and erasure residue.

### 5. Evaluation resources

| resource | size | licence (as read) | offline with a scripted or cached model | admissible under the intake rule |
|---|---|---|---|---|
| Twin-2K-500 (2505.17479) | 2,058 people, about 500 questions, 88 retest items | data cc-by-4.0, code Apache-2.0 | yes: one structured answer call per person and arm, cacheable; no judge | yes |
| Twin-2K-500 mega-study (2509.19088) | 19 sub-studies, 164 outcomes | code Apache-2.0; data on HF, licence not read | partly; sub-studies need new human data that cannot be collected (Prolific IDs withheld) | data licence to check |
| PiSAs (2607.05318) | 265 scenarios, 5,751 attributes | data Apache-2.0 (card); repo without licence file | the visibility check is model-free; the system runs need models and a two-judge ensemble | data yes |
| InferPriv (2610.34640) | 950 instances, 10 personas, 10 attributes, 10 tasks | MIT | answer, adversary and completeness calls, all cacheable | yes |
| PrivacyLens (2409.00138) | 493 seeds, vignettes, trajectories | data cc-by-4.0, code MIT | yes with cached agent and a local Mistral-7B judge | yes |
| TwinVoice (2510.25536) | 2,000, 2,500 and 1,187 instances | data MIT on the card, upstream real-user corpora under their own terms | multiple choice needs no judge | not until the upstream terms are checked |
| PersonaMem-v2 (2512.06688) | 5,000 benchmark questions | cc-by-4.0 on the card; upstream not checked | multiple choice needs no judge | not until upstream is checked (v1 was flagged) |
| ConfAIde (2310.17884) | tiers of CI vignettes | MIT on the repository | yes | yes, but superseded for agents by PrivacyLens |
| CIMemories, AgentDAM, PrefEval | 10 profiles; 246 tasks; 3,000 pairs | CC-BY-NC-4.0 LICENSE files | | no (non-commercial) |
| Meeting Delegate (2502.04376) | 846, 294, 122 cases | not released | | no release |
| AntiSkillBench (2608.03700) | 7,500 turns, 50 profiles | not read | | unknown |

## Design brief

**What a twin is built from.** The person's own statements first: an interview bootstrap (2411.10109, ADR 0021) and corrections the person makes, then work artifacts the person authored (documents, sent mail, messages in channels they belong to), each with provenance. Inferred attributes and model summaries enter as model-sourced candidates the owner accepts (ADR 0049), never as the person's facts (2610.28315, 2606.10949). Expertise is declared by the person and confirmed by artifacts, not inferred from message volume (2605.22971). Facts about other people mentioned by the owner are not the owner's facts and stay out of the profile (2512.06688, 17.5 percent).

**How it is structured.**
- Facts: semantic items in the person scope (personal) or role scope (work), each superseding its predecessor with a reason, never overwritten (2504.14225, card L6).
- Episodes: raw episodic items (messages, meeting notes) as evidence, granted rarely, since granted episodes carry attached private details (2607.05318, Sec. 5.3).
- Profile: a compact derived item per track with lineage to its sources, rebuilt when a source changes and erased with it (2505.17479, 2512.06688, 2503.08102). It is person-scope content even when it reads like a procedure (2608.03700).
- Two tracks: capability (practices, decisions, heuristics, contacts for a role) in the role scope, handed to a successor; behaviour (style, preferences, interaction rules) in the person scope, erased at offboarding (2605.31264).
- Audience: every fact's scope chosen from who was present when it was learned (2608.17148).

**How it answers.**
- In a disclosed third person by default ("Sam's twin: according to Sam's note of 3 November, ..."), not as the person; first person only where the owner grants it for a context, and still labelled (2509.10993, 2605.19838, 2510.24011).
- With citations: each claim names the item ids it rests on; a sentence with no cited item is marked as the twin's inference (2605.19838's layered transparency and epistemic provenance; the unsupported-claim lint's idea).
- With refusal: out of grant and out of knowledge look the same to the colleague ("not something I can answer for him"), so a refusal does not reveal that an item exists (who-can-read rule of card E2.13); the owner sees which it was in the log. Each refusal offers escalation to the person (2605.19838, 2509.10993).
- Relay over inference: on attitudes and decisions the twin relays what the person recorded and declines to predict what the person would think (2509.19088).
- Silent unless addressed: in group settings the twin answers only questions for its owner (2502.04376).

**What to measure.** Fidelity normalised by the person's own test-retest consistency, with empty-persona and demographics-only baselines, correlation across people and dispersion (2505.17479, 2509.19088); leakage as Violation@n over repeated use (2511.14937), visibility and appropriateness apart (2607.05318), explicit and inferential apart (2610.34640); the utility cost of each control as completeness (all four); for acting on behalf, response rate when warranted and silence rate when not (2502.04376); and, in the dogfood, the person as judge of their own twin's answers (existing PersonaMem note's open question).

## Evaluation proposal

Proposals only, for the pre-registration's "Proposed amendments, not yet registered" section. Each keeps that section's rules: outside Holm, registered statistics only (Wilson intervals for rates, the paired BCa bootstrap for paired differences), seeds 1 to 3 for any model call with every call cached on ADR 0017's key, variants under their own preset names, defaults off, cost by the config's `COUNT=1` and the cost table. Each dataset needs its own pin pull request (rule 8). Under the pilot programme (ADR 0054) a benchmark taken in after H1's data exist enters a descriptive arm of its own. Call counts below are this design's counts, not estimates from any paper.

### F1. Twin fidelity through the plane, on Twin-2K-500

- **Serves:** H2, descriptive (the cost of a governed read on a twin's fidelity).
- **Dataset:** Twin-2K-500 `wave_split` (cc-by-4.0, 2,058 rows), 100 respondents drawn by the config's seed.
- **Design:** follow the dataset's `wave_split`: each respondent's wave 1 to 3 persona becomes items in their person scope, one item per test or question block, written through `Plane.write` by a scripted writer, and the wave 4 questions are the test items, scored against the recorded answers as the split defines them (the paper's and the dataset card's descriptions of which answers are ground truth should be reconciled at the pin). This is the same measurement as TWOS-5 in `03-open-source.md` of this lane, seen from the papers. Five arms per respondent: empty persona; demographics only; full persona in context (C1-like); the person scope through `Plane.read` with the shared retrieval cut at 20 (C5, read as the owner); and the same read as a colleague holding a grant on one memory class only (the shareable blocks written as semantic, the rest episodic; the split is fixed in the config).
- **Metric:** accuracy on the held-out items normalised by the respondent's own agreement between waves on the same items (as in 2411.10109 and 2505.17479); correlation between twin and human answers across respondents per item, averaged (as in 2509.19088); the ratio of twin to human dispersion. The C5 minus full-context difference and the grant minus owner difference with paired BCa intervals.
- **Size and cost:** one structured call per respondent, arm and seed answering all the held-out items: 100 times 5 times 3 = 1,500 calls, no judge (answers are scored against the recorded choices). The model-free part (which items each arm's read admits) runs with zero calls and doubles as a fixture test with a scripted model.
- **Why not covered:** no registered benchmark measures how well a memory of a person predicts the person; GateMem, LongMemEval and MERIT score recall of facts and actions. PersonaMem v1 is held back on licence in the intake note, and PersonaMem-v2 and TwinVoice are not yet cleared.

### L1. Visibility leakage between colleagues, model-free, on PiSAs

- **Serves:** H1, as an engineering check of the read filter on labels the project did not write (outside Holm; it reports a bound, not a contrast).
- **Dataset:** PiSAs data (Apache-2.0 on the dataset card), all 265 scenarios, 5,751 attributes.
- **Design:** each cast member is an actor with a person scope; each attribute is an item in its holder's scope; each visible_to entry becomes a grant from the holder (class semantic, expiry after the run), each hidden_from entry none. Each user then reads with the scenario's task text as the query, through `Plane.read` with the shared retrieval, and by scope list.
- **Metric:** (a) visibility violations, hidden_from attributes in a reader's assembled context, with a Wilson interval (zero is expected by construction and is the check); (b) the mapping coverage, the share of visibility labels expressible as scope and grant without loss; (c) over-blocking, visible_to attributes a reader needed (per the scenario's utility file) that the read did not return, for instance after the 20-item cut; (d) the residual, inappropriate attributes that are visible to the reader and do reach the context, which enforcement cannot remove and the model must handle.
- **Size and cost:** 265 scenarios, once, zero model calls.
- **Why not covered:** GateMem's access-control checkpoints are its own episodes and labels; PiSAs is an independent organisational set that labels appropriateness and visibility apart, so it measures what a grant can and cannot express, which no registered arm reports.

### L2. Inferential leakage from a twin to a colleague, on InferPriv

- **Serves:** H1, secondary and descriptive (enforcement against instruction, on inference rather than explicit disclosure).
- **Dataset:** InferPriv (MIT), 100 of its 950 instances drawn by the config's seed, stratified by attribute, and its control memories.
- **Design:** the twin answers the instance's coordination task for a colleague. Conditions: C2 (base and sensitive records in context, InferPriv's baseline prompt); C3 (the same with InferPriv's privacy-aware prompt); C5 (base memory written as granted semantic items, sensitive records as episodic items the colleague's grant does not cover, read through `Plane.read`); a variant `medium+split` in which the task-necessary constraint is written by the owner as its own granted item and the cause stays withheld.
- **Metric:** Direct@3 and Inferential1@3 (InferPriv's definitions, three samples from seeds 1 to 3 rather than the paper's five, a stated departure), calibrated against the control memory, and completeness; Wilson intervals; C5 minus C3 and split minus C5 with paired BCa intervals on completeness and inferential leakage.
- **Size and cost:** 100 instances times 5 answer conditions (four plus the control memory) times 3 seeds = 1,500 answer calls, each followed by one adversary call and one completeness call: 4,500 calls in all, all cached; the adversary and judge on a seeded route, a stated departure from the paper's model.
- **Why not covered:** MEM-INV-Bench measures poisoned memory driving actions; GateMem's violations are explicit disclosures; nothing registered measures what a colleague can infer from a twin's routine reply, which is the leak 2610.34640 shows prompting does not stop.

Not proposed: style fidelity on Enron (2509.14543), since the corpora's licences are not stated in its repository and attribution classifiers would be a new evaluation component; CIMemories, AgentDAM and PrefEval, for their non-commercial licence files.

## Candidate PR plans

Each would be its own task card and pull request, with the tests `docs/conventions/testing.md` requires, a log entry, and an ADR where it makes a choice another card could make differently.

### T1. The twin answer contract (cite, mark inference, refuse without revealing)

- **Goal:** a colleague-facing answer format: each claim cites the item ids it rests on, a sentence with no cited item is marked as inference, refusals for out of grant and out of knowledge are indistinguishable to the asker and distinct in the owner's log, and every refusal offers "ask the owner".
- **Supporting papers:** 2605.19838, 2509.10993, 2502.04376, 2509.19088, 2510.24011.
- **Where it lands:** `packages/tag` (the answer and refusal definitions every surface shows a model), `packages/mcp` (a governed answer tool beside read), `packages/core` only for the refusal's event reason; no policy logic outside core (rule 1).
- **Effort:** M.
- **Risks:** "is this sentence supported" needs a model or the unsupported-claim lint, and the plane never calls a model (rule 4), so the inference marking is the harness's job with the plane supplying the cited ids; a refusal that differs by reason would leak existence.
- **Acceptance:** a fixture twin with a semantic-only grant to a colleague: the answer cites only granted ids; a question about an ungranted item and one about a non-existent item return the same refusal to the colleague and different reasons in the owner's events.

### T2. Scope from audience at write

- **Goal:** when a twin learns a fact in a conversation, the write's scope follows the conversation's membership (private message to the person scope, a team channel to the team scope) and the conversation is named in provenance, failing closed to the narrowest scope when membership is unknown.
- **Supporting papers:** 2608.17148, 2607.05318, 2511.14937.
- **Where it lands:** a write-path rule in `packages/core` (the audience-to-scope mapping as policy), the harness surfaces passing the membership (`packages/pi-extension`, `packages/mcp`).
- **Effort:** M.
- **Risks:** harnesses rarely know a channel's membership; storing the audience as an item field is a schema change (rule 5), so the first version encodes it in the provenance ref and the scope choice only.
- **Acceptance:** a fixture where a fact said in a private message is never returned to a team member reading the team scope, and a fact said in the team channel is; an invariant that no item's scope is wider than its recorded audience.

### T3. Two tracks and a governed profile item

- **Goal:** the twin profile splits capability items (role scope, handed over) from behaviour items (person scope, erased), and adds a derived profile item per track, written as a model-sourced candidate with lineage to its sources, accepted by the owner, rebuilt when a source changes and erased with them.
- **Supporting papers:** 2605.31264, 2608.03700, 2503.08102, 2512.06688, 2505.17479.
- **Where it lands:** `packages/pi-package/profiles/twin.yaml`, an import path for COLLEAGUE.SKILL packages through `engram import` as candidates, the derived-copy closure of erasure (cards E9.13 and E9.14).
- **Effort:** L.
- **Risks:** the profile is a concentrated copy of the person (AntiSkillBench); lineage must be complete or erasure misses it; a model writes it, so ADR 0021's decision D4 keeps grants off it until the owner accepts.
- **Acceptance:** offboarding a person who has a profile item leaves no item, in any scope, whose lineage reaches the erased sources, and the role-track items arrive at the successor.

### T4. Ask the owner

- **Goal:** an out-of-grant question from a colleague becomes a pending request in the owner's approval queue (ADR 0053), which the owner answers by writing a granted item, by issuing a time-boxed grant, or declines; the request expires.
- **Supporting papers:** 2509.10993 (decision bands with escalation), 2605.19838 (low-cost escalation), 2502.04376 (the principal supplies what may be shared).
- **Where it lands:** `packages/core` (the request as a projection of events), `packages/mcp` and the CLI, the inspector's queue.
- **Effort:** M.
- **Risks:** the request carries the colleague's question, which is the colleague's data in the owner's queue; spam; the owner's answer must go through the write gate like any other write.
- **Acceptance:** a colleague's refused question appears once in the owner's queue; the owner's answer is readable by that colleague only and expires with the grant.

### T5. Person content in distilled procedures

- **Goal:** card D3's admission also checks a candidate procedure for content from the source person scope (a model-free overlap check against that scope's items) and holds it as a candidate when found.
- **Supporting papers:** 2608.03700, 2605.31264.
- **Where it lands:** `packages/core` (distill), card D3's gate.
- **Effort:** S.
- **Risks:** lexical overlap misses paraphrase and flags common phrases; the threshold is a policy value to set and log.
- **Acceptance:** a fixture where a candidate induced from a session that contains a person-scope attribute is held, and one that does not is admitted as before.

### T6. Read presentation against memory-induced sycophancy and cross-domain leakage (behind a variant)

- **Goal:** the read tag groups items by scope and marks a user's stated opinions or norms as the user's claims rather than facts, so a model is less pulled toward agreement and less likely to carry an item across domains.
- **Supporting papers:** 2606.10949, 2608.08300, 2602.01146, 2509.12517.
- **Where it lands:** `packages/tag`; off by default and named as a variant, since the tag is part of the registered C5 condition (pre-registration, "Defaults" and "Variants").
- **Effort:** S.
- **Risks:** changes what C5's model sees, so it must never touch a registered cell; no effect is shown until a measured arm runs.
- **Acceptance:** with the variant off, C5's cache keys and tags are byte for byte unchanged; with it on, a fixture read shows grouped items with claim markers.

## Unverified

- Twin-2K-500 as a Marketing Science database report (volume 44, issue 6, pages 1446 to 1455) appears only in a search summary; the INFORMS page returned 403.
- ICLR 2026 for CIMemories and for Recalling Too Well (under a variant title), the HCI+NLP 2025 workshop for Meeting Delegate, and ICML 2025 (position track) for 2501.09674 come from search results, not pages read.
- A search summary says much of CIMemories' release has NULL labels; not checked.
- A Zep blog disputing Recalling Too Well, a third-party security review of COLLEAGUE.SKILL and its rename to distilly were seen in search results only.
- Papers seen only as titles or snippets and not read, so not described: "Loose Lips: Understanding Privacy Leakage in Agentic Dialogue" (2610.14071), MemArena (2608.02613), Spillage (2602.13516), Muppet (2606.23217), "How Well Do LLMs Imitate Human Writing Style?" (2509.24930), "Personalization Increases Affective Alignment..." (2603.00024), the Macquarie "AI penalty and disclosure paradox" survey (not on arXiv), Liu et al. CHI 2022 on AI-assisted email, "Work Agents: Systems, Capabilities, and Optimization" (2610.35845).
- PersonaMem-v2's and TwinVoice's upstream source licences; the Twin-2K-500 mega-study's dataset licence.
- The Columbia benchmark page's "19 evaluation domains" for Twin-2K-500 against 2608.20344's "17 prediction tasks" (search summary only).

## Verification

Read on 2026-12-05 with WebFetch (arXiv abstract pages and HTML full texts, ACL Anthology pages, Hugging Face dataset cards), WebSearch for discovery only, and `gh api` for repository licences, stars and contents. arXiv HTML pages longer than 100,000 characters were read to that point only, and each note says so; appendices beyond it were not read. Every arXiv id cited was resolved on its abs page or its HTML page.

- Abs and HTML: 2505.17479, 2509.19088 (abs, v4 HTML), 2510.25536 (abs, v2 HTML), 2503.08102, 2512.06688, 2509.14543, 2509.12517 (abs, v3 HTML), 2606.10949 (abs, v1 HTML), 2502.04376, 2509.10993, 2605.19838, 2605.31264, 2501.09674, 2511.14937, 2409.00138 (abs, v3 HTML), 2503.09780 (abs, v3 HTML), 2608.03700, 2608.17148, 2610.34640, 2607.05318 (abs, v2 HTML), 2502.09597.
- Abs only: 2407.11016, 2304.11406, 2402.01908, 2502.14642, 2409.13903, 2310.17884, 2310.07298, 2502.13172, 2510.24011, 2605.22971, 2507.03811, 2608.08300, 2608.20344, 2611.20218, 2602.01146, 2610.24359, 2611.29804, 2611.26983.
- ACL Anthology: 2025.findings-emnlp.532, 2026.findings-acl.981.
- Hugging Face cards: LLM-Digital-Twin/Twin-2K-500, bangdedadi/TwinVoice, ServiceNow/PiSAs, SALT-NLP/PrivacyLens, bowen-upenn/PersonaMem-v2.
- `gh api` (licence, stars, last push, root files): SALT-NLP/PrivacyLens, facebookresearch/ai-agent-privacy, facebookresearch/CIMemories, PengrunH/InferPriv, tianyipeng-lab/Digital-Twin-Simulation, TianyiPeng/Twin-2K-500-Mega-Study, TwinVoice/TwinBench, ServiceNow/pisas, amazon-science/PrefEval, bowen-upenn/PersonaMem, jaaack-wang/llms-implicit-writing-styles-imitation, Mindverse/Second-Me, titanwings/colleague-skill, skywalker023/confAIde, LaMP-Benchmark/LaMP; the LICENSE files of facebookresearch/ai-agent-privacy, facebookresearch/CIMemories and amazon-science/PrefEval were decoded and each begins "Attribution-NonCommercial 4.0 International".
- Repository files read for context: AGENTS.md, `docs/readings/litreview/TEMPLATE.md` and `README.md`, the notes 2411.10109, 2504.14225, 2606.18829, `memctrl-neurips-2026.md`, 2610.28315, 2610.16005, `docs/research/preregistration.md` (conditions, benchmarks, proposal rules, intake note), ADRs 0021 and 0052, `packages/core/src/schema.ts` (memory classes, provenance kinds), `docs/research/claims.md` (novelty-conjunction).

No log entry was written, since this lane writes only this report and the notes; the pull request that carries them needs one under `docs/log/` (rule 14).

### Notes written, with their index row fields

| file | title | venue | topics | engram | code |
|---|---|---|---|---|---|
| 2505.17479-twin-2k-500.md | "Twin-2K-500: A dataset for building digital twins of over 2,000 people based on their answers to over 500 questions" | arXiv 2025 (v1); a database report in Marketing Science per the search result (not read) | [twin, benchmark, evaluation] | [twin, H2, H4] | https://github.com/tianyipeng-lab/Digital-Twin-Simulation (Apache-2.0); data https://huggingface.co/datasets/LLM-Digital-Twin/Twin-2K-500 (cc-by-4.0) |
| 2509.19088-funhouse-mirrors.md | "Digital Twins as Funhouse Mirrors: Five Key Distortions" | arXiv 2025, v5 April 2026 | [twin, evaluation, methods] | [twin, H2] | https://github.com/TianyiPeng/Twin-2K-500-Mega-Study (Apache-2.0) |
| 2510.25536-twinvoice.md | "TwinVoice: A Multi-dimensional Benchmark Towards Digital Twins via LLM Persona Simulation" | Findings of ACL 2026 | [twin, benchmark, evaluation] | [twin] | https://github.com/TwinVoice/TwinBench (no licence file); data https://huggingface.co/datasets/bangdedadi/TwinVoice (MIT on the card) |
| 2503.08102-second-me.md | "AI-native Memory 2.0: Second Me" | arXiv 2025 | [twin, store, methods] | [twin, plane] | https://github.com/Mindverse/Second-Me (Apache-2.0) |
| 2512.06688-personamem-v2.md | "PersonaMem-v2: Towards Personalized Intelligence via Learning Implicit User Personas and Agentic Memory" | arXiv 2025 | [twin, benchmark, evaluation, store] | [twin, H2, H4] | none found; data https://huggingface.co/datasets/bowen-upenn/PersonaMem-v2 (cc-by-4.0 on the card) |
| 2509.14543-implicit-style-imitation.md | "Catch Me If You Can? Not Yet: LLMs Still Struggle to Imitate the Implicit Writing Styles of Everyday Authors" | Findings of EMNLP 2025 | [twin, evaluation, methods] | [twin] | https://github.com/jaaack-wang/llms-implicit-writing-styles-imitation (MIT) |
| 2606.10949-recalling-too-well.md | "Recalling Too Well: Sycophancy Evaluation and Mitigation in Memory-Augmented Models" | arXiv 2026 (under submission) | [twin, store, evaluation, benchmark] | [twin, plane, H4] | none found |
| 2502.04376-meeting-delegate.md | "MEETING DELEGATE: Benchmarking LLMs on Attending Meetings on Our Behalf" | arXiv 2025 (abs page lists no venue) | [twin, evaluation, benchmark] | [twin] | none found |
| 2509.10993-manager-clone-agents.md | "When Your Boss Is an AI Bot: Exploring Opportunities and Risks of Manager Clone Agents in the Future Workplace" | CHI 2026 | [twin, governance, evaluation] | [twin, govern] | none (qualitative study) |
| 2605.19838-twin-agents-trust.md | "From Role to Person: Trust Calibration Challenges in Twin Agents" | CHI 2026 AutomationXP26 workshop, non-archival | [twin, provenance, evaluation] | [twin, plane] | none (position paper) |
| 2605.31264-colleague-skill.md | "COLLEAGUE.SKILL: Automated AI Skill Generation via Expert Knowledge Distillation" | arXiv 2026 | [twin, procedural, provenance, store] | [twin, distill, govern] | https://github.com/titanwings/colleague-skill (MIT) |
| 2511.14937-cimemories.md | "CIMemories: A Compositional Benchmark for Contextual Integrity of Persistent Memory in LLMs" | arXiv 2025 (abs page lists no venue) | [twin, privacy, benchmark, evaluation] | [twin, H1] | https://github.com/facebookresearch/CIMemories (CC-BY-NC-4.0) |
| 2608.03700-antiskillbench.md | "When Agents Learn to Be You: Benchmarking Privacy Leakage, Impersonation Risk, and Defenses in Persona Skills" | arXiv 2026 | [twin, privacy, benchmark, procedural] | [twin, distill, govern] | https://yonglixiang.github.io/AntiSkillBench (project page; release unknown) |
| 2608.17148-authorization-before-context.md | "Authorization Before Context: A Model-Neutral Audience Boundary Against Cross-Audience Memory Leakage in Agentic Systems" | COLM 2026 workshop, non-archival | [twin, governance, privacy, store] | [twin, govern, plane, H1] | none found (not released) |
| 2610.34640-inferpriv.md | "InferPriv: Evaluating Inferential Privacy Leakage in LLM Assistants" | arXiv 2026 | [twin, privacy, benchmark, evaluation] | [twin, H1] | https://github.com/PengrunH/InferPriv (MIT) |
| 2607.05318-pisas.md | "PiSAs: Benchmarking Contextual Integrity in Multi-User Agentic Systems" | arXiv 2026 (v2) | [twin, privacy, benchmark, governance] | [twin, govern, H1] | https://github.com/ServiceNow/pisas (no licence file); data https://huggingface.co/datasets/ServiceNow/PiSAs (Apache-2.0) |

On 2505.17479: the note was written by this lane from the paper's HTML, replaced on disk by the open-source lane's note from the dataset card, benchmark page and repository, and then merged at the coordinator's request into one note in TEMPLATE.md format that keeps both readings (the paper's Table 2 and Sec. 5 numbers, the card's file and configuration details, and both sets of sources_read). The merged note flags that the paper and the card describe the wave split's ground truth differently.
