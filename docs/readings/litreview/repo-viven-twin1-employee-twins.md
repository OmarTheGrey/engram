---
id: repo-viven-twin1-employee-twins
title: Employee digital twin products, Viven, Twin1 AI, Read AI Ada and the leaver-capture tools
authors: Viven; Twin1 AI; Read AI; Eudia; IgniteTech; Sensay; Exit Insights (vendor pages and press)
venue: vendor documentation and press, read 2026-12-05
year: 2026
tier: new
topics: [twin, competitor, governance, provenance]
engram: [twin, govern, plane]
code: none found
sources_read: [https://www.viven.ai/, https://docs.viven.ai/docs/privacy/user-level-privacy-rules, https://docs.viven.ai/docs/privacy/personas, https://docs.viven.ai/docs/user/digital-twins/managing-and-sharing, https://docs.viven.ai/docs/user/working-with-twin/training-your-twin, https://docs.viven.ai/docs/whats-new/release-notes, https://www.viven.ai/terms.html, https://techcrunch.com/2025/10/15/eightfold-co-founders-raise-35m-for-viven-an-ai-digital-twin-startup-for-querying-unavailable-coworkers, https://diginomica.com/could-employee-digital-twins-streamline-collaboration-viven-co-founder-ashutosh-garg-thinks-so, https://www.twin1.ai/, https://www.twin1.ai/faq, https://www.twin1.ai/ai-governance, https://www.cityam.com/ai-startup-raises-20m-to-build-digital-twins-of-office-workers/, https://www.read.ai/post/ai-that-works-even-when-you-cant-read-ai-introduces-digital-twin, https://www.read.ai/digital-twin, https://www.eudia.com/news/eudia-launches-expert-digital-twins-defining-the-first-system-of-intelligence-for-enterprise-legal, https://euronews.com/next/2026/01/07/ai-software-that-can-create-digital-clones-of-employees-unveiled-at-ces-2026, https://sensay.io/, https://www.exit-insights.com/]
---

## Claim
A twin per employee that colleagues can ask became a funded product category in 2025 to 2026. The leaders govern sharing with per-asker scoping, owner block rules and owner review, and say little or nothing about disclosure to the asker or about what happens to the twin when its person leaves; Twin1 is the one vendor that states a leaver model (a delegate-overseen "Emeritus Twin").

## Method
Vendor documentation, terms and launch posts read on 2026-12-05, plus TechCrunch, diginomica, City AM and Euronews coverage. Viven: built from Drive, Docs, Box, Notion, Confluence, Slack, Teams, Gmail, Outlook, Granola, Jira, GitHub, Salesforce, Meet and an "Interview Me" elicitation session; answers cite the expert and source; write actions show "the exact message and waits for Allow"; served over MCP and API. Twin1: messages, email, Drive, Slack, Teams; answers, drafts and sends; a twin network; five governance controls on its page. Read AI Ada: a twin you cc by email, drawing on meetings and 20+ integrations, which "sidebars" with its owner before answering non-scheduling questions. Eudia, IgniteTech MyPersonas, Sensay and Exit Insights are narrower: legal expert judgement, video clones, and leaver knowledge capture.

## Key numbers
- Viven: $35M seed (TechCrunch, 15 October 2025). No accuracy figure; "Every answer makes the Twin sharper" (vendor claim, homepage).
- Twin1: "has raised $20m (£15m)" in "a round co-led by Bessemer Venture Partners, Tribeca Venture Partners and Aramco Ventures" (press report, City AM, 20 August 2026, paragraphs 1 and 2, https://www.cityam.com/ai-startup-raises-20m-to-build-digital-twins-of-office-workers/; re-read 2026-12-05; Twin1's own pages read do not state the amount).
- Twin1: "early customers have automated between 30 and 50 per cent of communications work" (vendor claim reported by City AM, same article, paragraph 5, which adds "the figure has not been independently verified").
- Read AI: launched 25 February 2026, free; "5MM+ monthly active users" and "$6,000 per employee annually" saved (vendor claims, launch post).
- Eudia: "80 to 90% faster contracting cycles" (vendor claim, press release).
- Sensay: "95%" knowledge retention (vendor claim, unsourced).

## What Engram borrows
- Viven's privacy layering, "the strictest rule always wins", and "There's no path around them" as the target semantics for consent opt-outs applied at share time (ADR 0052 today covers writes only); plan TW-GOV-5 and the sibling TW-ASK plans.
- Viven's default Standard persona ("Nothing that's privately yours leaks out") as evidence that asker-bounded reads are the market default: Engram composes answers from a read made as the asker (G1 in `docs/research/twin/01-current-state.md`).
- Twin1's hold-for-review, where "the colleague receives the response without gaining access to the underlying source": plan TW-GOV-5 over the approval queue (ADR 0053).
- Viven's owner query history: the owner disclosure log (TW-ASK-2), which Engram lacks because a read event is shown only to its maker (`packages/core/src/visible.ts`).

## What Engram does differently
Engram decides every read and write deterministically with a logged reason, splits a person's memory into a person scope erased at offboarding and role scopes handed to a successor, and gives a signed erasure receipt (`packages/core/src/receipt.ts`). Twin1 keeps the whole twin as an Emeritus Twin under a delegate; Engram keeps only work knowledge and erases the person, which matches the Belgian DPA's mailbox decision 64/2020 better (note gdpr-employee-twins).

## Risk to our claims
These products already deliver the demo (ask, answer with sources, draft, act) that Engram lacks entirely. A claim that Engram is "an employee twin" without an answering loop would not survive a side-by-side demo; claim the governance layer, and build TW-ASK-1 and TW-ASK-3 first.

## Open question
Is the Emeritus Twin, a persona kept after departure under a delegate, compatible with GDPR Article 17 and the Belgian DPA's one-to-three-month auto-reply limit, or does it survive only when stripped to role content?

## Notes
None of these vendors' pages state that answers are labelled as AI (AI Act Article 50(1)). Viven's security page is a placeholder "under active development". Failed: Viven's offboarding is press only; IgniteTech's product page returned 404. See also notes 2605.31264-colleague-skill, 2509.10993-manager-clone-agents, 2605.19838-twin-agents-trust.
