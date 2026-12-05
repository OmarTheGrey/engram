---
id: works-councils-ai-codetermination
title: Works council and co-determination rules for AI at work, Germany, France and the Netherlands
authors: German Bundestag (BetrVG); Bundesarbeitsgericht; ArbG Hamburg; French Code du travail and tribunaux judiciaires; Dutch WOR
venue: statutes and case law 2016 to 2026, read 2026-12-05
year: 2026
tier: new
topics: [twin, governance, compliance]
engram: [twin, govern]
code: none found
sources_read: [https://www.gesetze-im-internet.de/betrvg/__87.html, https://www.gesetze-im-internet.de/betrvg/__90.html, https://www.gesetze-im-internet.de/betrvg/__80.html, https://www.bundesarbeitsgericht.de/entscheidung/1-abr-7-15/, https://www.lto.de/recht/hintergruende/h/arbg-hamburg-24bvga-1-24-chatgpt-einsatz-arbeit-beteiligung-betriebsrat, https://code.travail.gouv.fr/code-du-travail/l2312-8, https://code.travail.gouv.fr/code-du-travail/l2312-38, https://cms.law/fr/fra/a-la-une/quand-le-cse-stoppe-le-deploiement-de-l-ia, https://cms.law/fr/fra/legal-updates/copilot-365-n-est-pas-un-projet-important-rendant-necessaire-la-consultation-du-cse, https://www.awvn.nl/medezeggenschap/hr-van-a-tot-z/or-en-privacy/]
---

## Claim
In Germany, France and the Netherlands an employer cannot switch on an employee twin built from company mail, chat and meetings without the works council: Germany and the Netherlands give a consent right over systems suitable to monitor behaviour or performance, and France requires prior consultation, which courts have enforced against AI "pilots".

## Method
German statute text read on gesetze-im-internet.de and the BAG decision page; the Hamburg labour court decision via LTO's report; French Code du travail articles on code.travail.gouv.fr and two 2025 to 2026 rulings via CMS Francis Lefebvre's summaries; the Dutch WOR via AWVN (wetten.overheid.nl showed a browser check).

## Key numbers
- BetrVG section 87(1) no. 6: co-determination over "technischen Einrichtungen, die dazu bestimmt sind, das Verhalten oder die Leistung der Arbeitnehmer zu überwachen"; 87(2): failing agreement, "entscheidet die Einigungsstelle" (re-read 2026-12-05).
- BAG 13 December 2016, 1 ABR 7/15, Rn. 22: "bestimmt" if "objektiv geeignet"; the employer's subjective intent "kommt es nicht an".
- Section 90(1) no. 3 names "den Einsatz von Künstlicher Intelligenz"; section 80(3) deems an expert necessary to assess AI.
- ArbG Hamburg 16 January 2024, 24 BVGa 1/24: no co-determination where ChatGPT ran in employees' private browser accounts the employer could not access.
- TJ Nanterre 14 February 2025 (RG 24/01457): AI tools in a "pilot" were "une première mise en œuvre", suspended pending CSE consultation. TJ Paris 10 February 2026 (n° 25/57412): a voluntary four-month Copilot test did not yet need it.

## What Engram borrows
- The deployment pack (TW-GOV-4 in `docs/research/twin/04-products-and-governance.md`): the policy, read matrix, retention, who-can-read counts and the absence of an evaluation view, exported for the council and its expert.
- A recorded activation precondition (works agreement reference, CSE opinion date) before a tenant enables twins.
- The Cedar export (ADR 0041) and `engram simulate` as tools an outside expert under section 80(3) can run.

## What Engram does differently
Engram can show the council what the twin did, decision by decision, with reasons and a verifiable chain (ADR 0038); the products read offer admin consoles but no artefact a council can audit independently.

## Risk to our claims
"Objectively suitable" means even Engram's own decision log, which records who read what, is a monitoring device in German law. Selling the log as a governance feature to a German employer invites the question of who may read the log; the pack must state it.

## Open question
Should the twin profile ship a works-agreement template whose clauses map one to one onto policy fields, so the agreement and the enforced policy cannot drift?

## Notes
Dutch WOR article 27 lettering (k for personal data, l for monitoring systems) differs between secondary sources; check the statute. German 2026 commentary (Taylor Wessing) returned 403. AI Act Article 26(7) adds an EU duty to inform workers' representatives for high-risk systems from 2 December 2027 (note eu-ai-act-twin-transparency).
