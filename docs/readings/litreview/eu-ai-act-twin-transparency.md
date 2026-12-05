---
id: eu-ai-act-twin-transparency
title: EU AI Act provisions that bind employee twins, Articles 4, 5(1)(f), 26(7), 50 and Annex III point 4, with the Digital Omnibus dates and the Code of Practice on marking and labelling
authors: European Parliament and Council; European Commission (guidelines and code of practice pages)
venue: Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744 (Digital Omnibus on AI, OJ L series 24.7.2026), read 2026-12-05
year: 2026
tier: new
topics: [twin, governance, compliance, disclosure, provenance]
engram: [twin, govern]
code: none found
sources_read: [http://publications.europa.eu/resource/celex/32024R1689, http://publications.europa.eu/resource/celex/32026R1744, https://artificialintelligenceact.eu/article/50/, https://artificialintelligenceact.eu/article/3/, https://artificialintelligenceact.eu/article/5/, https://artificialintelligenceact.eu/annex/3/, https://artificialintelligenceact.eu/article/26/, https://artificialintelligenceact.eu/article/113/, https://digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content, https://digital-strategy.ec.europa.eu/en/news/commission-publishes-code-practice-marking-and-labelling-ai-generated-content, https://digital-strategy.ec.europa.eu/en/library/commission-publishes-guidelines-prohibited-artificial-intelligence-ai-practices-defined-ai-act, https://data.consilium.europa.eu/doc/document/PE-30-2026-INIT/en/pdf, web search summaries of law-firm notes on the Digital Omnibus and of C2PA text embedding]
---

## Claim
For a text twin that answers colleagues, the AI Act's live duties are transparency (Article 50, applicable since 2 August 2026) and the ban on emotion inference at work (Article 5(1)(f), since 2 February 2025). A system that interacts with people must tell them they are dealing with an AI, at the latest at the first interaction, unless it is obvious, and generative systems must mark output as machine-readable synthetic content; the Commission's voluntary code (published 10 June 2026) is how providers and deployers show they comply. The high-risk regime (Annex III point 4, from 2 December 2027) applies only if the twin is used to evaluate, allocate or decide about workers, which a product can design out.

## Method
Article text read on artificialintelligenceact.eu (a secondary mirror; EUR-Lex returned empty pages to this pass; `docs/compliance/README.md` holds the Official Journal fetch for the articles it cites). The Commission's code of practice policy page and news item, and the February 2025 guidelines on prohibited practices, read. The application dates and the Omnibus provisions cited were checked in the Official Journal on 2026-12-05: Regulation (EU) 2024/1689 (http://publications.europa.eu/resource/celex/32024R1689) and Regulation (EU) 2026/1744 of 8 July 2026, OJ L series 24.7.2026 (http://publications.europa.eu/resource/celex/32026R1744), both fetched as XHTML from the Publications Office with the headers `research/scripts/crosswalk.py` uses. The Omnibus's political agreement date and C2PA text details come from web search summaries only.

## Key numbers
- Article 50(1): people informed "that they are interacting with an AI system" unless "obvious from the point of view of a natural person"; 50(5): "at the latest at the time of the first interaction or exposure".
- Article 50(2): synthetic text, audio, image, video "marked in a machine-readable format and detectable as artificially generated or manipulated"; exception for "an assistive function for standard editing".
- Article 50(4) text: deployers disclose AI-generated text published "with the purpose of informing the public" on matters of public interest, unless it has "undergone a process of human review or editorial control".
- Article 50 applies from 2 August 2026: Article 113 of Regulation (EU) 2024/1689, "It shall apply from 2 August 2026", whose exceptions (a) to (c) do not name Article 50 (Official Journal text); the Commission policy page says "applicable from 2 August 2026".
- Commission pages: the Code of Practice on marking and labelling published 10 June 2026, adherence voluntary (news item); about 190 signatories by end of July 2026; draft Article 50 guidelines 8 May 2026 (policy page).
- Article 111(4), added by Article 1 point (39)(b) of Regulation (EU) 2026/1744: "Providers of AI systems, including general-purpose AI systems, generating synthetic audio, image, video or text content, that have been placed on the market before 2 August 2026 shall take the necessary steps in order to comply with Article 50(2) by 2 December 2026." Recital 38 calls it "a transitional period of four months". It covers only the marking duty of Article 50(2); it never covered Article 50(1). (Official Journal text.)
- Article 113 as amended by Article 1 point (40) of Regulation (EU) 2026/1744: point (c), Annex III high-risk from 2 December 2027 and Annex I from 2 August 2028; point (a), new Article 5(1)(ba) and (bb) (intimate deepfakes, child sexual abuse material) and 5(1a), (1b) from 2 December 2026. (Official Journal text.)
- Digital Omnibus political agreement 2026-05-07 (law-firm summaries via web search, unverified).
- Commission guidelines (non-binding): emotion inferred "from written text (content/sentiment analyses)" is outside the ban; from keystrokes, faces, voice inside; "monitoring the emotional tone in hybrid work teams" from video calls is prohibited.

## What Engram borrows
- A disclosure label at first contact and a machine-readable stamp on every twin answer: plan TW-GOV-1 in `docs/research/twin/04-products-and-governance.md`. Every `twin_ask` answer carries a plain disclosure line and a structured flag (`ai_generated`, `on_behalf_of`, `owner_reviewed`, `read_id`) (`docs/research/twin/06-ingestion-and-interop.md`, F10). A twin speaking for a named person is the case where "obvious" cannot be assumed.
- A declared intended purpose that excludes evaluation and allocation, enforced at read: TW-GOV-2.
- Article 26(7)'s duty to inform workers' representatives, met even when not high-risk, by a generated pack: TW-GOV-4.

## What Engram does differently
The crosswalk (`docs/compliance/README.md`) leaves Article 50 uncited because the plane neither interacts with people nor generates content. That stays true for the plane; the twin responder built on it does both, so the obligation lands in the harness layer and is evidenced by the plane's log. Engram is a local tool run by an organisation or a person, so the provider and deployer roles may fall on the operator, not the project; the report does not give legal advice and says who decides.

## Risk to our claims
Who is the Article 50(2) "provider" when a twin composes a general-purpose model's output is not settled in the pages read. If the deployer-built twin is a provider, marking is the product's duty, not the model vendor's; TW-GOV-1 must not claim to settle it. A disclosure line can also be stripped by the asker's agent before a human sees it; Engram can only make it present and machine-readable at the boundary it controls.

## Open question
Does a twin's reply that the owner edits and sends count as "standard editing" or as human review that lifts the 50(4) text duty, and should the product log which? A second: does a twin answer a colleague's agent receives (no human in the loop yet) count as "interaction with a natural person" under 50(1), or only when the agent relays it?

## Notes
An earlier reading of this note rested on the Council's pre-signature text (PE-CONS 30/26 of 18 June 2026, https://data.consilium.europa.eu/doc/document/PE-30-2026-INIT/en/pdf) and took the regulation number 2026/1744 and its publication dates from secondary sources (iubenda, Cuatrecasas, EFTA). On 2026-12-05 the Official Journal texts were read: Regulation (EU) 2026/1744 of 8 July 2026, published OJ L series 24.7.2026, in force "on the third day following that of its publication" (XHTML sha256 9d754652b867722807e4219c85912ce354233e58a1b4eb8c7752b4d1922993db), and Regulation (EU) 2024/1689 (XHTML sha256 8f0b656302f9864cc87e040c371f209a9d65ae1a6cecc25ca5eb737e872d721a). The provisions quoted above read the same in both texts. Article 4 as amended (Official Journal): "take measures to support the development of AI literacy", with no guaranteed level. Annex III service desk page returned 429. The Article 50 page shows two versions of paragraph 7 and an "amended" tag; check the Official Journal text before relying on details.

C2PA's unstructured-text method embeds a manifest as invisible Unicode variation selectors (search summaries of the spec section and of the `c2pa-text` and `c2pa-unstructured-text` packages); those are default-ignorable code points that Engram's strict content hash strips, so it is not used for answers.

Merged on 2026-12-05 from a second note on Article 50 written the same day (`eu-ai-act-article-50-labelling.md`, now deleted), which added the Commission's news item, the 50(1) "obvious" wording, the Omnibus agreement date from search summaries, the C2PA text finding and the `twin_ask` flag. The two notes did not disagree on a fact. The Code's publication date (10 June 2026), its voluntary status, the 2 August 2026 application date, the about 190 signatories and the 8 May 2026 draft guidelines were rechecked against both Commission pages on 2026-12-05. The Omnibus's political agreement date (2026-05-07) was not rechecked and stays attributed to the law-firm summaries; the Council text read is dated 18 June 2026, which is the text's date, not the agreement's.

Related notes: `2512.13907-ai-act-verification-mapping.md` (the earlier note on the AI Act's high-risk requirements; it does not cover Article 50).
