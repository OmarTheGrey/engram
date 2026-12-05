---
id: ethics-digital-duplicates
title: Ethics of digital duplicates and employee clones, with 2025 to 2026 cases of employers cloning staff
authors: Danaher and Nyholm (2024); Methuku and Myakala (2025); Brooke (2025); Sharma, Zhou and Berisha (2025); press
venue: AI and Ethics 2024; arXiv 2025; CHI 2025; Fortune, Sixth Tone, Ynetnews, Computerworld 2025 to 2026
year: 2026
tier: new
topics: [twin, governance, survey]
engram: [twin]
code: none found
sources_read: [https://philosophicaldisquisitions.blogspot.com/2024/07/the-ethics-of-personalised-digital.html, https://arxiv.org/html/2502.21248v1, https://arxiv.org/abs/2504.18807v1, https://arxiv.org/abs/2507.16247, https://techpolicy.press/digital-twins-demand-a-new-social-contract, https://fortune.com/europe/2025/05/20/ubs-bank-ai-generated-video-avatars-analysts/, https://www.computerworld.com/article/3994250/klarna-presented-quarterly-results-with-ai-ceo.html, https://fortune.com/2026/04/21/meta-will-start-tracking-employees-screens-and-keystrokes-to-train-ai/, https://www.ynetnews.com/tech-and-digital/article/s1u9nz53bg, https://www.sixthtone.com/news/1018594/he-quit-baidu.-but-first-he-had-to-build-an-ai-version-of-himself.]
---

## Claim
The ethics literature converges on four conditions for a duplicate of a person: informed consent to creation and to ongoing use, revocable at any time; transparency to the third parties it talks to; harm mitigation; and no use where real presence is the point. Employer cases from 2025 to 2026 show both the good pattern (volunteers, approval of each output, a disclaimer on every clip) and the bad one (a twin built from a departed employee's data without separate consent).

## Method
Danaher and Nyholm's principle read through the first author's blog summary (the Springer page redirected to a login). Methuku and Myakala ("Digital Doppelgangers", arXiv 2502.21248), Brooke ("Clones in the Machine", CHI 2025, arXiv 2504.18807) and Sharma, Zhou and Berisha (PRAC3, arXiv 2507.16247, interviews with 20 voice actors) read at abstract or HTML level. Cases from press.

## Key numbers
- Danaher and Nyholm: "informed consent to the creation and ongoing use", "transparency in interactions between the duplicate and third parties" (blog summary).
- UBS: more than 36 of 720 analysts volunteered for video avatars; each approves the script; every clip carries an AI disclaimer (Fortune, 20 May 2025).
- PRAC3: 20 voice actors interviewed; calls for "enforceable boundaries for ethical reuse" (abstract).
- Meta: screen and keystroke capture on US staff machines to train AI (Fortune, 21 April 2026).

## What Engram borrows
- Ongoing, revocable consent as an event-backed record rather than a policy-file entry (G6 in `docs/research/twin/01-current-state.md`; ADR 0052 left the consent record to a later card).
- Transparency to third parties: TW-GOV-1's label.
- UBS's per-output approval as the product pattern for TW-GOV-5.
- The "no use where presence matters" condition as a reason the twin redirects, rather than impersonates, after departure (TW-GOV-3).

## What Engram does differently
The literature argues for consent and deletion as principles; Engram turns them into enforced, logged decisions (consent opt-outs denied under `engram/write/consent`, erasure with a signed receipt) and makes their effect checkable.

## Risk to our claims
The Baidu engineer's "It's like leaving a tombstone" (Sixth Tone, 28 May 2026) and the Chinese HR "AI employee" case (Ynetnews, date unclear) show twins built at or after departure under pressure; an offboarding that hands role knowledge to a successor can be framed the same way. The briefing in TW-GOV-3 must be reviewed by the leaver, not extracted from them.

## Open question
Is a twin that only answers from role scopes, never in the person's voice, still a "duplicate" in Danaher and Nyholm's sense, or a team knowledge base?

## Notes
See notes 2411.10109-generative-agents-1000 (consent and restricted access in the 1,000-people study), 2509.10993-manager-clone-agents and 2605.19838-twin-agents-trust. A claim that the 1,000-people bank gives each participant an audit log of queries to their agent appears only in a third-party summary and is not confirmed. Iglesias et al. (American Journal of Bioethics, 2024) seen in search results only.
