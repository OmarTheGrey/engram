# Survey and December top-up: search log

Date: 8 December 2026.

Scope:
- **Part A:** prior surveys, SoKs and position papers, 2024 to 8 December 2026, whose subject overlaps agent memory governance.
- **Part B:** papers first posted between 21 November and 8 December 2026 on agent memory with a governance property.

How the work was done:
- Every outside request was generic: no names, emails or project terms in any query, URL or header.
- Pages were fetched from arxiv.org (abs, HTML, PDF) and from export.arxiv.org (the arXiv API).
- Reading and coding were shared between this session and its agents.
- Output is in `surveys.json` (54 objects) and `surveys-comparison.md`.

## Searches

### Web searches (WebSearch, mode "extended")

| # | Part | Query |
|---|---|---|
| 1 | A | survey memory security LLM agents poisoning privacy governance arXiv 2026 |
| 2 | A | SoK agent memory security systematization of knowledge |
| 3 | A | privacy in LLM agent memory survey persistent memory personal data forgetting |
| 4 | A | "memory governance" LLM agents survey OR position paper |
| 5 | A | "Memory in the Age of AI Agents" survey |
| 6 | A | agent skills security survey malicious skills supply chain procedural memory 2026 |
| 7 | A | trustworthy agent memory survey access control multi-user shared memory |
| 8 | A | survey machine unlearning LLM agents memory deletion right to be forgotten agentic |
| 9 | A | position paper agent memory should be governed accountable provenance audit LLM agents arXiv |
| 10 | A | multi-agent memory survey shared memory consistency security LLM 2026 arXiv |
| 11 | A | memory poisoning attacks defenses survey LLM agents taxonomy |
| 12 | A | survey self-evolving agents memory safety risks experience library skill library |
| 13 | B | arXiv December 2026 agent memory poisoning attack |
| 14 | B | arXiv 2612 LLM agent memory privacy leakage benchmark |
| 15 | B | agent memory unlearning deletion benchmark November 2026 arXiv 2611 |
| 16 | B | malicious agent skills detection arXiv 2612 skill hub |
| 17 | B | stale memory temporal validity LLM agents arXiv 2612 provenance access control memory |
| 18 | B | shared memory multi-agent access control governance arXiv late November 2026 |

The web searches for Part B surfaced only two papers inside the window (2611.29804, 2611.30913) and one just inside it (2612.06827). The arXiv API queries below were the main source for Part B.

### arXiv API queries (export.arxiv.org)

| # | Part | Query | Results |
|---|---|---|---|
| Q1 | B | abs:memory AND abs:agent | 315 |
| Q2 | B | (abs:skill OR abs:skills) AND (abs:agent OR abs:agents) AND (abs:malicious OR abs:security OR abs:safety OR abs:poison) | 15 |
| Q3 | B | (abs:RAG OR abs:retrieval) AND (abs:poisoning OR abs:unlearning OR abs:forgetting OR abs:provenance) AND abs:agent | 25 |
| Q4 | B | abs:memory AND (abs:LLM OR abs:agentic OR abs:assistant) AND (abs:poisoning OR abs:privacy OR abs:unlearning OR abs:forgetting OR abs:deletion OR abs:governance OR abs:provenance OR abs:stale) | 48 |
| Q5 | B | (abs:personalization OR abs:personalized OR abs:profile) AND (abs:privacy OR abs:leak OR abs:contextual) AND (abs:LLM OR abs:agent) | 25 |
| Q6 | A | (abs:survey OR ti:SoK) AND (abs:memory OR abs:skills) AND (abs:agent OR abs:agents) | 195 |

All Part B queries were restricted to submittedDate 2026-11-21 00:00 to 2026-12-08 23:59. Q6 was restricted to 2024-01-01 to 2026-12-08.

Q1 to Q5 gave 367 unique records:
1. A keyword screen of titles and abstracts kept 141 of the Q1 to Q3 records; the 26 records only Q4 and Q5 returned were kept without it, giving 167. The screen required one governance term (poison, inject, attack, privacy, leak, access control, permission, authori, principal, stale, forget, unlearn, delet, eras, provenance, audit, govern, trust, malicious, secur, safety, revoc, expir, validity, retention, consent, integrity, conflict and related terms) and, for Q1 to Q3, one memory term.
2. Titles of the 167 were read by hand, which left 43 abstracts to read.
3. Of those 43, 26 were coded and 17 opened and excluded.

Q6 titles were read by hand. Surveys whose subject overlaps were opened.

A further source of Part A candidates was Table 1 and the related-work paragraph of 2604.16548 v7. It names 12 surveys; those on agent memory or agent security were followed up: 2604.23338, 2512.13564, 2504.15965, 2512.23343, 2603.21654, 2605.06716 (Luo et al.) and 2610.00093.

## Counts

| | Part A | Part B | Total |
|---|---|---|---|
| Opened on arXiv (abs page) | 50 | 43 | 93 |
| Read in full or in part beyond the abstract | 29 | 26 | 55 |
| Included in `surveys.json` | 28 | 26 | 54 |
| Opened and excluded | 21 | 17 | 38 |

Notes on the counts:
- **Part A included:** the 7 named papers plus 21 found by search.
- **Part B included:** 21 core and 5 context. 2612.06948 is Part A although first posted on 4 December.
- **Read but not coded:** 2606.30306 was read in full but is not in `surveys.json`, because it is already coded in `defences.json` in this folder. Its account is in `surveys-comparison.md`.

Not coded here because they are already coded in sibling top-up files (not opened in this session):
- 2603.11768 (SSGM, `defences.json`);
- 2611.31307 (MIMPA, posted 22 November 2026, `attacks.json`).

## Opened and excluded

### Part A

All were judged on the abs page.

| id | Title | Reason |
|---|---|---|
| 2604.15367 | SoK: Security of Autonomous LLM Agents in Agentic Commerce | Payment and commerce protocol security; memory is one threat among many. |
| 2507.21046 | A Survey of Self-Evolving Agents: What, When, How, and Where to Evolve | Capability survey of self-evolution; safety is not its subject. 2610.00093 covers its safety side. |
| 2605.23989 | Towards trustworthy agentic AI: a comprehensive survey of safety, robustness, privacy, and system security | General agent trustworthiness; memory is not a stated focus in the abstract. Not read further; a candidate for a later pass. |
| 2609.13731 | Trustworthy Agentic AI: A Comprehensive Cybersecurity and Systems Survey | General agent cybersecurity; memory named only as one capability. Not read further. |
| 2510.23883 | Agentic AI Security: Threats, Defenses, Evaluation, and Open Challenges | General agentic security taxonomy. Not read further. |
| 2607.12406 | Isolation as a First-Class Principle for LLM-Agent System Safety | Isolation across all agent failures; memory poisoning is one example. Not read further. |
| 2605.03213 | When Agents Handle Secrets: A Survey of Confidential Computing for Agentic AI | Hardware confidential computing, not memory governance. |
| 2602.22680 | Toward Personalized LLM-Powered Agents: Foundations, Evaluation, and Future Directions | Capability survey of personalisation; no governance focus in the abstract. |
| 2609.08599 | Graph-Based Personalized Memory for LLM Agents | Representation and retrieval survey; no governance focus in the abstract. |
| 2602.05665 | Graph-based Agent Memory: Taxonomy, Techniques, and Applications | Representation survey; no governance focus in the abstract. |
| 2607.08032 | What to Keep, What to Forget: A Rate-Distortion View of Memory Compaction | Compaction for efficiency, not erasure or governance. |
| 2512.16301 | Adaptation of Agentic AI: A Survey of Post-Training, Memory, and Skills | Adaptation methods; no governance focus in the abstract. |
| 2506.23844 | A Survey on Autonomy-Induced Security Risks in Large Model-Based Agents | General agent security; memory poisoning is one of several risks. Not read further. |
| 2602.19555 | SoK: A Taxonomy of Attack Vectors and Defense Strategies for Agentic Supply Chain Runtime | Runtime tool and retrieval supply chain; not memory. |
| 2603.07379 | SoK: Agentic Retrieval-Augmented Generation | Architecture and evaluation of agentic RAG; not governance. |
| 2608.17275 | When Agents Act on Web3: An Attack-Surface Survey of MCP, Skills, and Tool Calling | Blockchain execution threat model; skills only as a channel. |
| 2605.25435 | Security of OpenClaw Agents: Fundamentals, Attacks, and Countermeasures | Single-framework security survey; memory is one of several threats. Not read further; a candidate for a later pass. |
| 2609.12413 | SoK: Rethinking Jailbreaking in the Era of Agentic AI | Jailbreaking; memory is not its subject. |
| 2611.15170 | An Experience Report on Teaching Students to Evaluate AI Agent Skills as Authorization Decisions | Education report, not a survey. |
| 2602.17692 | Agentic Unlearning: When LLM Agent Meets Machine Unlearning | A primary method paper, not a survey, and outside the Part B window. Flagged for the main corpus. |
| 2610.17659 | Can Agents Truly Forget? Explore Machine Unlearning for LLM Agents | A primary paper, not a survey, and outside the Part B window. Flagged for the main corpus. |

### Part B

All were judged on the abs page and abstract.

| id | Date | Title | Reason |
|---|---|---|---|
| 2611.38579 | 2026-11-28 | LaunderBench | Provenance use in the retrieval step of research agents; no persistent memory. |
| 2612.01503 | 2026-12-01 | DC-Bench: Does Agent Memory Keep What Decisions Depend On? | Memory utility benchmark with no governance property. |
| 2611.41714 | 2026-11-30 | Controlled Autonomy for Agentic AI | Tool-action control plane; not memory. |
| 2611.37500 | 2026-11-27 | From Denial to Detour | Authorisation bypass through tool-denial hints; not memory. |
| 2611.36646 | 2026-11-26 | AskWearables | Policy-gated broker over a personal data store the agent does not write; not agent memory. |
| 2611.34920 | 2026-11-25 | μ-Bench | Multi-user voice tasks within a session; no persistent memory. |
| 2612.08973 | 2026-12-05 | Hijacking Output Channels of Tool-Using LLM Agents for Privacy Exfiltration | In-session disclosure; not memory. |
| 2612.06137 | 2026-12-03 | Signals, Not Verdicts (PrismGuard) | In-session state tracker for a runtime monitor; not long-term memory. |
| 2611.33605 | 2026-11-25 | The Detour Is the Danger | Workflow recovery downgrades; skills used but no memory governance. |
| 2612.08363 | 2026-12-04 | Threshold-able Hybrid Search on Metadata and Text | Retrieval abstention for a security-domain memory store; no governance control. |
| 2611.40954 | 2026-11-30 | Compare Before You Pack (Vernier) | Evidence selection for QA; outdated turns pruned for accuracy, not governance. |
| 2612.02638 | 2026-12-01 | AI Agents Enable Mass Profiling | OSINT profiling by agents; not agent memory. |
| 2612.04019 | 2026-12-02 | ImpliCue | Attribute inference from a conversation; no persistent memory. |
| 2612.06945 | 2026-12-04 | AgentMixerBench | Disclosure of supplied user facts in agent-to-agent conversation; no persistent memory. |
| 2611.32018 | 2026-11-24 | Structure-Aware Transformers for Hierarchical Authorization in Personal AI Agents | Predicts permission approvals; not memory. |
| 2611.34624 | 2026-11-25 | HoMe | Harness optimisation for memory accuracy; no governance property. |
| 2612.10884 | 2026-12-07 | DejaVuBench | Experience transfer benchmark; no governance property. |

## Not reached

These were seen in search results or reference lists but not opened, so they are not included:
- **Bodea et al.**, "SoK: privacy risks and mitigations in retrieval-augmented generation systems" (SaTML 2026). Cited by 2604.16548; the arXiv id was not searched.
- **"From Private Experience to Collective State: A Survey of Multi-Agent Memory Formation and Maintenance"**. Seen only as a GitHub list pointing to ResearchGate; not opened.
- **"A Survey of Agent Skills: Toward Procedural Infrastructure for LLM Agents"** (preprints.org 202605.1276). Not opened.
- **The ACL Anthology record of 2604.16548** (2026.emnlp-main.2296). Not opened; the venue is taken from the arXiv comment.

## Fetch problems

| id | Problem |
|---|---|
| 2612.06827 | No arXiv HTML (conversion failure); the PDF (14 pages) was read instead. |
| 2610.00093 | The HTML stops at Sec. 3.9; the PDF was read for Secs. 4 to 10 and Appendices A to E. The abs page date (8 September 2026) and the PDF title-page date (2 October 2026) differ. |
| 2609.30909 | The HTML is truncated at Sec. 8.2; the PDF was read for Secs. 8.2 to 10. |
| 2606.04990 | The HTML ends inside Appendix B.2; later appendices were not read (read_depth partial). |
| 2612.07772 | Supplementary sections are missing from the HTML; the governance, provenance and deletion ablations were not read (partial). |
| 2612.07503 | Appendix B and the end of the Limitations were cut off in the HTML (partial). |
| 2611.40585 | Appendix A did not render in the HTML. |
| 2604.16548 | Figures 1 to 3 did not render; all text was readable. |
