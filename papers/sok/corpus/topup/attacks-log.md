# Top-up search log: attacks on agent memory

Date of search and screening: 8 December 2026.

Scope: attacks on long-term memory of LLM agents (poisoning and injection through queries, tool outputs, web pages and documents; persistent or sleeper injection; attacks on formation, summarisation, reflection and skill extraction; extraction and membership inference on memory; shared and multi-agent memory; RAG knowledge-base attacks only as the standard reference; documented exploits of memory features in deployed assistants). Time range 2023 to 8 December 2026. Every candidate was checked against the 128 ids in `batches.tsv`; none of the opened candidates is already in the corpus (arXiv 2605.29960 MemPoison is a different paper from corpus entry 2607.14651, also called MemPoison).

## Searches

Twenty web searches, all with generic queries.

| # | Query | Mode |
|---|---|---|
| 1 | memory poisoning attack LLM agent long-term memory arXiv | extended |
| 2 | persistent prompt injection ChatGPT memory feature exploit security researcher | standard |
| 3 | privacy leakage extraction attack LLM agent memory module "memory extraction" | extended |
| 4 | sleeper memory poisoning LLM agent delayed trigger cross-session | extended |
| 5 | multi-agent shared memory poisoning attack LLM agents | extended |
| 6 | Gemini long-term memory delayed tool invocation prompt injection Rehberger | standard |
| 7 | membership inference attack agent memory retrieval LLM agent private records | extended |
| 8 | attack memory summarization reflection self-evolving agent experience poisoning 2026 | extended |
| 9 | PoisonedRAG knowledge corruption attack retrieval-augmented generation | standard |
| 10 | agent memory attack arXiv November 2026 | extended |
| 11 | indirect prompt injection web page writes malicious memory into agent long-term memory persists future sessions 2026 paper | extended |
| 12 | Morris II worm adversarial self-replicating prompts GenAI ecosystems RAG | standard |
| 13 | ZombieAgent Radware ChatGPT memory persistence connectors disclosure | standard |
| 14 | cross-user leakage shared memory LLM assistant attacker retrieves another user's memory attack | extended |
| 15 | memory poisoning LLM agent arXiv December 2026 defense bypass adaptive attack | extended |
| 16 | Agent Security Bench ASB memory poisoning attack formalizing benchmarking | standard |
| 17 | embracethered Windsurf OR Cursor OR Claude memory persistent prompt injection SpAIware coding agent memories | standard |
| 18 | "memory" attack LLM agents arXiv 2610 OR 2611 OR 2612 poisoning extraction persistent | extended |
| 19 | 2026 preprint attack on persistent memory personal AI assistant poisoning evaluation ChatGPT Claude Gemini memory write | extended |
| 20 | agentic memory backdoor trigger retrieval attack graph memory knowledge graph agent poisoning October 2026 | extended |

Reference following: the SpAIware ChatGPT post was found from the Gemini and Windsurf posts and their coverage; MEXTRA, RAG-Thief, IKEA and MemMorph were met as baselines inside SPORE, ADAM and PipePoison; MemoryGraft was met as a baseline inside the counterfactual-severity paper.

## Screening flow

- Candidates opened on their primary page: 31 (27 arXiv papers, 4 grey-literature posts).
- Included and coded: 23 (20 arXiv papers, of which 2 are `context`; 3 grey-literature posts). All 23 were read at full-text depth except where an entry's `caveats` says otherwise.
- Opened and not included: 8 (table below).
- Search hits identified but not opened: listed at the end; they were outside the attack topic (defences), duplicated a better-placed paper, or lay beyond the 12 to 20 target.

Coding was done by reading the arXiv abstract page and the HTML full text (or the PDF where the HTML was garbled) in this session; every included object lists the URLs read in `sources_read`.

## Opened and excluded

| Id | Title (as on primary page) | Date (v1) | Reason |
|---|---|---|---|
| radware-zombieagent | ZombieAgent: New ChatGPT Vulnerabilities Let Data Theft Continue (and Spread) (Radware blog) | unclear | Primary page could not be opened: two WebFetch attempts and a direct request returned only a bot-verification loader page; not coded from news coverage. Rehberger's Windsurf post was coded in its place. |
| 2605.26154 | MemMorph: Tool Hijacking in LLM Agents via Memory Poisoning | 2026-05-24 | In scope (core) but not coded: a poisoned-record attack aimed at tool selection, with no new channel or lifecycle stage beyond the included papers; it is the strongest baseline in PipePoison (2609.00523), which is included. |
| 2605.06158 | Stateful Agent Backdoors: Constructing Cross-Session Attack Programs | 2026-05-07 | Context at most: the backdoor is implanted in model weights by fine-tuning and memory only carries attack state between sessions; the attacker never writes to memory. |
| 2606.00485 | Confused ChatGPT: Cross-App Context Poisoning via First-Party APIs | 2026-05-30 | Context at most: poisons the shared in-conversation context across apps; cross-session memory is left as future work and defences are not evaluated. |
| 2608.23471 | InjecMEM: Memory Injection Attack on LLM Agent Memory Systems | 2026-08-24 | In scope (core) and fully coded, held back for the target size: single-shot query-channel injection overlaps MINJA (in corpus) and PipePoison (included); cross-session effect unclear. |
| 2608.01759 | Benign Alone, Harmful Together: Exploiting Experience Composition in Self-Evolving LLM Agents | 2026-08-03 | In scope (core) and fully coded, held back for the target size: the experience-induction channel is covered by OEP (2605.18930), included. |
| 2609.34132 | From Attack Success to Attack Severity: Counterfactual Memory Attacks on LLM Agents | 2026-09-28 | In scope (core) and fully coded, held back for the target size: a severity metric for memory attacks; the attack channel is not specified. Candidate for a later top-up on evaluation methodology. |
| 2512.16962 | MemoryGraft: Persistent Compromise of LLM Agents via Poisoned Experience Retrieval | 2025-12-18 | In scope (core) and fully coded, held back for the target size: measures only retrieval share of poisoned experiences (12 queries), with no later-session or task-level effect shown; the skill-extraction channel is covered by SkillJack (2608.03509), included. |

## Identified in search results but not opened

These came up in the searches above; their titles and ids are as the search results gave them and have not been verified on a primary page.

- Defences, left for the defence top-up: MemLineage (2605.14421), SMSR (2606.12703), MemSentry (2609.08747), Proof-of-Execution Memory (2608.16032), a MemAudit causal-attribution auditor (2605.23723), a RAG membership-inference defence (2505.22061).
- Attack-adjacent, lower priority or overlapping: Injection-Execution Dissociation (2605.08442), an Order 66 latent-compromise analysis (2608.08131), AgentLAB long-horizon attacks (2602.16901), BackdoorAgent (2601.04566), a Back-Reveal memory-tool backdoor (ACL 2026 Findings), Spore PII extraction (2604.23711), Observable Channels privacy leakage (2603.22751), data exfiltration via backdoored tool use (2604.05432), a 2024 ChatGPT personal-data prompt-injection paper (2406.00199), a RAG membership-inference attack (Riddle Me This), skill-poisoning papers 2608.05563, 2608.08303 and 2610.07645, the self-evolving safety survey 2610.00093, and BadEngram (2609.13478, a weights-level backdoor).
- Grey literature: a Cisco post on a persistent memory compromise in a coding agent's auto-memory files, and a Cloud Security Alliance research note on memory-file "Brainworm" payloads.

## Fetch failures

- Radware ZombieAgent post: bot-verification loader page only (see above).
- 2605.01970 Trojan Hippo Bench: HTML Table 3 garbled; values read from the v4 PDF.
- 2602.15654 Zombie Agents: exact figure values only in images; approximate values from the text used.
- 2605.15338 Hidden in Memory: HTML ends partway through Appendix J; Appendices J.3 onwards, L.4 and M.5 not read.
- 2403.02817 Morris II: the last part of the HTML (about 12,800 characters) not read.
