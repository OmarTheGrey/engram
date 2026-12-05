---
id: gdpr-employee-twins
title: GDPR in employment as it bears on employee twins, with EDPB, WP29, CJEU and national DPA texts
authors: European Parliament and Council; EDPB; Article 29 Working Party; CJEU; Belgian, Italian, Spanish and UK data protection authorities
venue: GDPR (Regulation 2016/679) and guidance and decisions 2017 to 2026, read 2026-12-05
year: 2026
tier: new
topics: [twin, governance, compliance, retention]
engram: [twin, govern, plane]
code: none found
sources_read: [https://gdpr-info.eu/art-6-gdpr/, https://gdpr-info.eu/recitals/no-43/, https://gdpr-info.eu/art-7-gdpr/, https://gdpr-info.eu/art-15-gdpr/, https://gdpr-info.eu/art-17-gdpr/, https://gdpr-info.eu/art-20-gdpr/, https://gdpr-info.eu/art-21-gdpr/, https://gdpr-info.eu/art-22-gdpr/, https://gdpr-info.eu/art-35-gdpr/, https://gdpr-info.eu/art-88-gdpr/, https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_202005_consent_en.pdf, https://ec.europa.eu/newsroom/article29/items/610169, https://ec.europa.eu/newsroom/article29/items/611233, https://curia.europa.eu/jcms/upload/docs/application/pdf/2023-03/cp230054en.pdf, https://www.edpb.europa.eu/system/files/2024-12/edpb_opinion_202428_ai-models_en.pdf, https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/10207132, https://www.autoriteprotectiondonnees.be/publications/decision-quant-au-fond-n-64-2020.pdf, https://www.aepd.es/en/press-and-communication/blog/ai-voice-transcription-ii-accountability-rights-and-transparency, https://www.aepd.es/prensa-y-comunicacion/notas-de-prensa/la-aepd-publica-un-decalogo-para-delegar-tareas-en-asistentes, https://cy.ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/monitoring-workers/data-protection-and-monitoring-workers/, https://datenschutz-hamburg.de/fileadmin/user_upload/HmbBfDI/Datenschutz/Informationen/DSFA_Muss-Liste_fuer_den_nicht-oeffentlicher_Bereich_-_Stand_17.10.2018.pdf, https://www.cnil.fr/sites/default/files/atoms/files/liste-traitements-avec-aipd-requise-v2.pdf]
---

## Claim
An employee twin rests on a basis other than consent for most purposes, must be reachable by access and erasure down to its derived artefacts, must not decide about the employee on its own, and must stop speaking for a leaver at departure. No EU or national authority found has spoken about "employee twins" by name; the nearest texts are on consent at work, monitoring, AI models, voice, transcription, agents and a leaver's mailbox.

## Method
GDPR articles read on gdpr-info.eu (secondary mirror; EUR-Lex returned empty pages). EDPB Guidelines 05/2020 on consent, WP29 Opinion 2/2017 (WP249) and portability guidelines (WP242 rev.01), CJEU press release 54/23 on C-34/21, EDPB Opinion 28/2024, Garante provvedimento 789 of 18 December 2025, Belgian DPA decision 64/2020, two AEPD texts of 2026, the ICO's monitoring guidance (Welsh-language mirror; ico.org.uk returned 403), and the German DSK and CNIL DPIA lists. PDFs were read from saved copies with pdftotext.

## Key numbers
- EDPB Guidelines 05/2020 (version 1.1; version 1.0 adopted 4 May 2020), section 3.1.1 "Imbalance of power", paragraph 21: "the EDPB deems it problematic for employers to process personal data of current or future employees on the basis of consent as it is unlikely to be freely given. For the majority of such data processing at work, the lawful basis cannot and should not be the consent of the employees". Paragraph 22: "employees can only give free consent in exceptional circumstances, when it will have no adverse consequences at all whether or not they give consent." (PDF, re-read 2026-12-05.)
- EDPB Opinion 28/2024 paragraph 29: a model "fine-tuned on the voice recordings of an individual to mimic their voice" "cannot be considered anonymous".
- Belgian DPA, Litigation Chamber, decision 64/2020 of 29 September 2020, paragraph 26: the mailbox is blocked "au plus tard le jour de leur départ effectif", after warning the person and setting an auto-reply naming whom to contact "pendant une période de temps raisonnable (à priori 1 mois)"; depending on the context and the person's level of responsibility "un délai plus long peut être admis ne pouvant idéalement dépasser 3 mois", and the extension "doit être motivée et se faire avec l'accord de la personne concernée ou, au minimum, après l'en avoir avertie". Paragraph 40: business content is retrieved "avant son départ et en sa présence"; footnote 1 quotes Council of Europe CM/Rec(2015)5, principle 14.5, to the same effect. Fine EUR 15,000 (paragraph 67 and operative part). (PDF, re-read 2026-12-05.)
- WP242: for employees portability "typically applies only if the processing is based on a contract"; inferred and derived data "are not covered".
- DSK must-list (version 1.1, 17 October 2018) items 8 and 11: employee behaviour data usable to assess work; AI to assess personal aspects.
- AEPD transcription (20 April 2026): joining after a warning rejected as consent (PS/00342/2023); retention stated for "both the voice recording and the transcription".

## What Engram borrows
- Belgian 64/2020 as the concrete leaver rule for TW-GOV-3: stop at the latest on the day of departure; a redirect a priori for one month, longer only with reasons, by role, ideally not beyond three months, and with the person's agreement or notice (paragraph 26); handover before departure in the person's presence (paragraph 40, footnote 1).
- EDPB 28/2024 paragraph 29: style profiles and any fine-tune are personal data, so erasure and the subject export (`engram export --subject`, card E9.16) must reach derived items; the lineage count in the export report is the start.
- WP242's provided, observed, inferred split for TW-GOV-6.
- The AEPD decalogue (least privilege, "el agente prepara y la persona aprueba", action history, a way to stop it) as the checklist for TW-GOV-5, TW-ASK-2 and TW-LR-5.
- Article 22 and the DSK items for the no-evaluation rule (TW-GOV-2) and the DPIA pack (TW-GOV-4).

## What Engram does differently
Engram is a component, not the controller: it records decisions and enforces a policy, and the controller supplies purposes, bases and retention (`docs/compliance/README.md`, "What it is not"). It already erases a person scope with a receipt (ADR 0010, ADR 0051, `packages/core/src/receipt.ts`), which none of the products read documents.

## Risk to our claims
Article 17(3) exceptions (legal obligation, legal claims) require keeping some items through an erasure; Engram has no legal-hold notion, so an erase that removes everything could itself breach a retention duty. A hold with a recorded reason is needed before "erasure on offboarding" is sold to regulated employers.

## Open question
Is the role-scope handover a "further processing" of the leaver's data that needs its own compatibility assessment under Article 6(4), given that role scopes refuse episodic and model content by design?

## Notes
CJEU C-34/21: national rules under Article 88 that "merely reiterate" the GDPR "must be disregarded", so a works agreement or Article 6 must carry the basis. Garante 789: voice "può essere classificato" as biometric, then Article 9 applies. ICO guidance is "under review" after the Data (Use and Access) Act. Not found: EDPS, CNIL, Dutch AP, BfDI statements on employee twins (search budget ran out).
