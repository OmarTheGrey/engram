# Where the SoK can go

Checked by web search on 8 December 2026. Dates move; read the call itself before planning around any of them. Items marked "not checked" were not confirmed on the venue's own page.

## The plan

1. Post a preprint on arXiv once the authors have reviewed the draft. The field produced four overlapping surveys in the last six months, so priority matters.
2. Submit to USENIX Security '27, cycle 2, if the draft is ready by the registration date.
3. Otherwise, or after a rejection, submit to IEEE S&P 2028, cycle 1.

## Venues

| Venue | Deadline | Format | Takes SoKs | Notes |
|---|---|---|---|---|
| USENIX Security '27, cycle 2 | registration 19 January 2027, paper 26 January 2027 | USENIX template (not IEEE) | yes, title prefixed "SoK: " | Symposium 11 to 13 August 2027, Denver. Page limit, anonymity rules, preprint policy and policy on generative tools: not checked, read the call. |
| IEEE CSF 2027, winter cycle | 28 January 2027 | IEEE two-column, 12 pages, double-blind | yes | A foundations venue; the fit is partial. Notification 5 April 2027. |
| ACM CCS 2027, cycle 1 | about 15 January 2027 (tentative; the call was a draft) | ACM | not checked | Conference 11 to 15 October 2027, Atlanta. |
| IEEE S&P 2028, cycle 1 | not published; the 2027 edition's first cycle closed on 11 June 2026 | IEEE compsoc, US letter, anonymised, SoK references outside the page count | yes, "SoK:" prefix and a checkbox | The usual home of SoKs. The 2027 call's body limit should be read from the call; 13 pages is the limit EuroS&P 2027 states. |
| IEEE SaTML 2028 | not published; the 2027 deadline was 29 September 2026 | IEEE | yes ("SoK:" in the title; 12 pages in the 2026 call) | A good fit for the subject. |
| IEEE EuroS&P 2028 | not published; the 2027 deadline was 2 December 2026 | IEEE, 13 pages of body | yes | |

Closed for this cycle: IEEE S&P 2027 (second cycle 17 November 2026), IEEE EuroS&P 2027 (2 December 2026), IEEE SaTML 2027 (29 September 2026).

Journals (IEEE TDSC, ACM Computing Surveys and others) take submissions at any time and were not checked.

## Before submitting anywhere

- Authors in order: Omar M. Shafiy, Shady A. Adham, Mohamad T. Saafan, Amany Eissa, Hoda Mokhtar (the lead's word, 2026-12-08; the fifth added last, where the lead gave no place). The affiliation, Egypt University of Informatics for all five, was filled in from the project's description and is to be confirmed; contact emails are not in the draft. `main.tex` is set to show names; set `\anonymoustrue` before a double-blind submission.
- The title has no "SoK:" prefix: the lead removed it on 2026-12-08. Every SoK track in the table above requires the prefix (and IEEE S&P a checkbox as well), so it goes back in for a submission there; an arXiv preprint does not need it.
- The Threats to Validity section says that the authors are building a system that enforces memory policy outside the model. Check that the wording is what you want to disclose, and declare the same to the chairs where a venue asks for conflicts of interest.
- The draft has no Ethics Considerations or Open Science section: the lead removed both on 2026-12-08. USENIX Security requires both (outside the page limit) and may reject a submission without them, so they go back in for that venue; the removed text is in the branch's history (`papers/sok/sec/statements.tex` at commit 6b14c323).
- The body is 13 pages to the end of the conclusion.
- The paragraph "Use of language models" in the Method section is two sentences, shortened on the lead's word of 2026-12-08: the authors conceived and directed the study and answer for it; the tools assisted, under their direction, in cross-checking and validating the results and in the writing. It is the paper's only mention of the tools (the clause in Threats to Validity was removed on the lead's word). The lead took search and coding out of the list; this repository is public and its log of 2026-12-08 records that the assistant also ran the search and the coding, so settle the final wording against the venue's policy before submitting. Every venue above has a policy on generative tools; read it and adapt the paragraph. IEEE requires disclosure of generated text in the acknowledgements.
- The paper makes no promise to release anything: on the lead's word of 2026-12-08 the abstract's last sentence (the release of the coded corpus, the verification records and the build scripts) was removed, with every mention of an artefact a reader could consult (Method, Appendix) and the "public codebook" of the Introduction. A venue that asks for an artefact or an Open Science statement needs that decided again.
- The repository is public. A double-blind venue will want the artefact link anonymised, and a preprint on arXiv is compatible with double-blind review only where the call says so.
- USENIX needs the paper moved to the USENIX template. The text, tables and figures carry over; the two full-width tables need their widths rechecked.

## Sources

- USENIX Security '27: https://www.usenix.org/conference/usenixsecurity27 and https://www.usenix.org/conference/usenixsecurity27/call-for-papers
- IEEE S&P 2027: https://sp2027.ieee-security.org/cfpapers.html ; deadline listings at https://sslab.skku.edu/deadlines.html
- IEEE EuroS&P 2027: https://eurosp2027.ieee-security.org/cfp.html
- IEEE SaTML 2027: https://www.ieee-security.org/Calendar/cfps/cfp-SaTML2027.html
- IEEE CSF 2027: https://www.ieee-security.org/TC/CSF2027/cfp.html
- ACM CCS 2027: https://www.sigsac.org/ccs/CCS2027/
