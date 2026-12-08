# Top-up search log: privacy, contextual integrity and forgetting

Date of search: 8 December 2026. Topic: leakage of remembered personal information across contexts, recipients, sessions or users; user control and transparency over assistant memory; deletion, unlearning and verification of forgetting for agent memory and RAG stores; retention and data minimisation; regulatory analyses of agent memory; memory-induced harms without an attacker (sycophancy, over-personalisation). Range 2023 to 8 December 2026.

## Searches

All run with the WebSearch tool. Queries were generic (no names of people or projects).

| # | Query | Mode |
|---|---|---|
| 1 | contextual integrity persistent memory LLM assistant privacy leakage arXiv | extended |
| 2 | user perceptions ChatGPT memory feature privacy study users control what assistant remembers | extended |
| 3 | machine unlearning retrieval-augmented generation knowledge base deletion right to be forgotten RAG | extended |
| 4 | LLM agent memory forgetting deletion verification residue summaries embeddings 2026 arXiv | extended |
| 5 | personalization sycophancy user memory profile LLM agreement harmful remembered attributes | extended |
| 6 | GDPR right to erasure LLM agents memory purpose limitation data minimisation paper | extended |
| 7 | cross-session privacy leakage memory-augmented chatbot multi-user benchmark | extended |
| 8 | memory management interface conversational agent user study editing deleting memories transparency | extended |
| 9 | PersistBench persistent memory LLM cross-domain leakage sycophancy benchmark | standard |
| 10 | retention policy data minimization agent memory personal data what to store privacy-preserving memory LLM agent | extended |
| 11 | privacy-preserving personal memory LLM assistant sanitization before storing memory PII abstraction 2025 | extended |
| 12 | "memory" LLM agent privacy November 2026 arXiv contextual integrity forgetting | extended |
| 13 | unlearning agent memory benchmark verify forgetting LLM agent delete user data dependency | extended |
| 14 | RAG knowledge base unlearning benchmark erase documents retrieval-augmented forgetting evaluation arXiv | extended |
| 15 | differential privacy conversation memory long-term agent attribute-level transcript privacy | extended |
| 16 | consent memory AI companion users disclosure personal information long-term memory chatbot study CHI CSCW | extended |
| 17 | agent memory privacy leakage benchmark December 2026 personal assistant sensitive information remembered | extended |
| 18 | "memory" LLM over-personalization irrelevant user preferences injected harmful personalization benchmark | standard |
| 19 | MemCtrl "Do users have control over their agent's memory" | standard |
| 20 | "Relational Gains, Privacy Strains" ChatGPT memory arXiv | standard |
| 21 | users perceptions experiences ChatGPT memory feature interview study CHI 2026 arxiv "memory feature" | extended |

References were also followed from the papers read (for example PersistBench and MemJoin led to OP-Bench and HUSH-Bench; MemPrivacy and DP-MemView cross-cite).

## Screening flow

- Searches run: 21.
- Candidates whose primary page was opened and read: 34 (33 arXiv abstract pages, one NeurIPS 2026 virtual poster page). Full HTML text was downloaded for the 19 arXiv papers coded and read in part.
- Included: 20 (18 core, 2 context), in `privacy.json`.
- Excluded after opening: 14 (table below).
- Primary page could not be opened, so not screened further: 3 (listed under fetch failures).
- Already in the 128-paper corpus and therefore skipped when they surfaced: CIMemories (2511.14937), PiSAs (2607.05318), InferPriv (2610.34640), AfterDeleteBench (2610.31366), the memory unlearning benchmark Bemula (2610.18052), Disclosure Begets Disclosure (2610.28315), Recalling Too Well (2606.10949), Authorization Before Context (2608.17148), Deployment-Time Memorization (2606.10062), GateMem (2606.18829), AgentDAM (2503.09780), ConfAIde (2310.17884), the long-term memory security survey (2604.16548), What to Admit and How to Present (2610.11188).

Overlap with other top-up files, for the merge: 2610.04195 (MemLeak, cross-user) is also in `attacks.json`, and 2602.01146 (PersistBench) is also in `freshness-eval.json`. Both are kept here because their main subject is in this topic; the coding here is from the privacy angle.

## Included

| id | Short name | Relevance |
|---|---|---|
| 2602.01146 | PersistBench | core |
| 2610.24359 | MemJoin | core |
| 2606.06055 | HUSH-Bench | core |
| 2605.09530 | MemPrivacy | core |
| 2608.16551 | SP-Mem | core |
| 2608.03130 | DP-MemView | core |
| 2609.35233 | EP-Mem | core |
| 2610.04195 | MemLeak (cross-user, multi-tenant) | core |
| 2606.29788 | MemLeak (multimodal deletion residue) | core |
| 2611.18133 | LinEra lineage-complete erasure | core |
| 2602.17692 | Agentic Unlearning (SBU) | core |
| 2610.17659 | AUBench | core |
| 2610.27607 | FENCE, what AI should forget | core |
| 2602.01450 | The Algorithmic Self-Portrait (ChatGPT memory audit) | core |
| 2609.22720 | Disability disclosure and memory, contextual integrity | core |
| 2508.07664 | Users' privacy perceptions of RAG-based memory | core |
| 2608.08300 | Structured memory against over-personalisation | core |
| memctrl-neurips-2026-aiw | MemCtrl (NeurIPS 2026 workshop, abstract only) | core |
| 2601.13722 | OP-Bench | context |
| 2509.12517 | Interaction context increases sycophancy | context |

## Opened and excluded

| id | Title (short) | Reason |
|---|---|---|
| 2610.05162 | MemAdapter, against memory-induced sycophancy | A reasoning-time sycophancy mitigation; behavioural, no privacy or governance property; PersistBench and the context papers already cover memory-induced sycophancy. |
| 2611.26983 | Privacy Protection in Self-Evolving Personal Agents | A thematic survey; left to the survey search to avoid duplication (flag: it is privacy-specific and dated 20 November 2026, so the survey search should check it). |
| 2612.05616 | Governing model memory: right to erasure under the GDPR | Regulatory analysis of erasure from LLM weights, not of agent memory stores. |
| 2308.01542 | Memory Sandbox | A transparency and editing interface for in-conversation context management (design probe, no evaluation); no privacy property; trimmed to keep the set at 20. |
| 2610.09470 | Before Bringing It Up: companions and memory use | Appropriateness of recalling memories in companions, judged by LLM judges; behavioural rather than privacy; trimmed to keep the set at 20. |
| 2606.21710 | PrivacyAlign | General contextual privacy alignment of agents; persistent memory is one source among tool calls, not the subject. |
| 2608.02613 | MemArena | General on-device personal memory benchmark; permission-aware access is one of six dimensions. |
| 2608.21544 | Agentic Tool Unlearning | Unlearning against recovery through tools such as web search; no agent memory store. |
| 2604.20300 | FSFM selective forgetting | Forgetting framework framed around efficiency with a claimed 100% elimination of security risks from controlled experiments; weak governance content; not coded. |
| 2601.16621 | RPEval, rational preference utilisation | Personalisation reasoning quality; no privacy or governance property. |
| 2603.16557 | BenchPreS, preference selectivity | Whether stored preferences are applied in third-party communication; norm-appropriateness of style, borderline; excluded to keep the set focused. |
| 2609.36373 | Audience-Bound Persistent Memory | Access-control system for audience-scoped memory; in the defences and access-control search (already present in `defences.json`). |
| 2604.21308 | CI-Work | Contextual integrity over enterprise retrieved context, not state written by the agent. |
| 2601.10754 | Privacy management with AI companions | Interview study of companion privacy generally; memory is not its subject. |

## Fetch failures

- ACM Digital Library returned HTTP 403 to both WebFetch and curl, so these were not opened and are not included: "Relational Gains, Privacy Strains: Exploring Users' Perceptions and Experiences with ChatGPT's Memory Feature" (CHI 2026, doi 10.1145/3772318.3791635) and "From Storage to Interpretation: User Perceptions, Practices, and Challenges with Long-term Memory in Agents" (doi 10.1145/3765766.3765843). No arXiv version was found for either. Both look in scope and are worth a manual read.
- OpenReview refused automated access (browser verification and 403 from the API) for MemCtrl (forum ANdD72u0aO); MemCtrl was coded from the NeurIPS virtual page abstract only.
- Seen in search results but not opened: an IEEE paper analysing the content of ChatGPT's memory (ieeexplore document 11131839) and an ACM paper on usable, privacy-respecting long-term memory (doi 10.1145/3772363.3799198).
- arXiv HTML rendering dropped inline mathematics in several papers, so some numbers stated in running text (for example in PersistBench Sec. 6.2 and the structured-memory paper) were unreadable and were not coded.
