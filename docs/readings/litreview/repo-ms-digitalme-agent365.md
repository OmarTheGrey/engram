---
id: repo-ms-digitalme-agent365
title: Microsoft DigitalMe, Agent 365, Entra Agent ID and Work IQ memory for agents
authors: Microsoft (Inside Track post by Alex Fleck, Learn documentation, message centre)
venue: Microsoft Inside Track and Learn, pages dated 2026-04 to 2026-11, read 2026-12-05
year: 2026
tier: new
topics: [twin, competitor, governance, provenance, identity]
engram: [twin, govern, plane]
code: none found
sources_read: [https://www.microsoft.com/insidetrack/blog/meet-digitalme-our-ai-digital-twin-that-works-on-our-behalf/, https://learn.microsoft.com/en-us/entra/agent-id/what-is-microsoft-entra-agent-id, https://learn.microsoft.com/en-us/entra/id-governance/agent-id-governance-overview, https://learn.microsoft.com/en-us/microsoft-agent-365/developer/identity, https://learn.microsoft.com/en-us/microsoft-agent-365/overview, https://www.microsoft.com/en-us/microsoft-agent-365, https://mc.merill.net/message/MC1539004, https://techcommunity.microsoft.com/blog/microsoft365copilotblog/a-closer-look-at-work-iq/4499789, https://learn.microsoft.com/en-us/microsoftteams/interpreter-agent-teams, https://learn.microsoft.com/en-us/microsoftteams/facilitator-teams, https://blogs.microsoft.com/blog/2026/09/25/introducing-the-new-copilot-with-home-code-and-autopilot/]
---

## Claim
Microsoft's internal DigitalMe pilot is a working employee twin in Teams and Outlook that labels every message as the agent's, and Microsoft's agent stack gives agents their own directory identities with a human sponsor whose role passes to the manager when the sponsor leaves. Memory itself stays ungoverned: it is read by other agents over MCP, but still outside retention and audit (see `repo-ms-copilot-memory-purview.md`), and neither source describes a per-item consent model for what the twin may reveal.

## Method
The Inside Track post (11 June 2026) and Learn pages read; all are vendor-authored and nothing was tested. DigitalMe draws on "the same knowledge bases and resources that its user can access" (SharePoint sites, Teams channels), can monitor Teams chats or incoming mail, and was built in Copilot Studio. Entra Agent ID adds agent identity blueprints, agent identities and agent users with sponsors; agents run as themselves, on behalf of a user ("the user is the token subject and the agent identity is the actor"), or as their own user account. Work IQ exposes the user's memory profile to authorised agents read-only. Teams Interpreter can simulate the speaker's voice.

## Key numbers
- DigitalMe, early experiments (Inside Track post; vendor claims, the post does not say how they were measured): "158 questions handled in one 60-minute session"; around 60 to 90 minutes of manual moderation saved; more than 60 chat messages per session; "Around 90% of questions answered satisfactorily".
- Entra Agent ID (overview page, dated 2026-04-14, updated 2026-11-17): agent identities created from agent identity blueprints; supports OAuth 2.0, MCP and A2A; "available for all Microsoft Entra customers"; extending Entra security features to agents requires Microsoft Agent 365.
- Agent 365: $15 per user per month annual; Microsoft 365 E7 $99 per user per month includes it (pricing page).
- Interpreter: 20 hours per user per month with a Copilot licence; the voice simulation setting defaults to "Simulate my voice" (Learn page, 17 November 2026).
- Work IQ memory over MCP: rollout from early December 2026 (MC1539004, third-party mirror).

## What Engram borrows
- DigitalMe's per-message label ("a label appears at the beginning of each message indicating that it originates from the agent") as the default for TW-GOV-1 (AI Act Article 50(1)).
- The colleague-facing shape for `twin_ask` (`docs/research/twin/06-ingestion-and-interop.md`, F9, F10).
- The subject and actor pair of on-behalf-of tokens as the model for recording who a twin acted for (ADR 0060's delegated attestation; G2 in `docs/research/twin/01-current-state.md`).
- Entra as an issuer an ADR 0042 subjects file can map, so an enterprise can authenticate askers and twins with its own directory.
- Sponsor transfer to the manager on departure, and a default inactivity policy, as inputs to TW-GOV-3 (who holds a role scope's handed-over agents).

## What Engram does differently
Microsoft governs the agent's identity and access; Engram governs each memory write and read with a reason, and erases the person scope at offboarding with a signed receipt. DigitalMe answers from everything its user can access; Engram's twin reads as the asker and answers only from items the person granted to that asker, each cited, and every answer is a logged read the person can review. Microsoft's memory page states memory actions are not audited and retention does not apply.

## Risk to our claims
Agent 365 plus Entra Agent ID covers identity, approval and lifecycle for agents at enterprise scale. If Microsoft extends Purview audit to memory and Work IQ's MCP path becomes writable under policy, Engram's gap narrows to the reason per decision and the erasure receipt. "Grounded in everything I can see" is also easier to set up and the vendor reports high satisfaction; Engram's stricter model may answer less often, and that utility cost must be measured, not assumed.

## Open question
Interpreter's page describes no notice to listeners that a voice is simulated; does a simulated voice in a meeting count as a deep fake under AI Act Article 3(60), and who must disclose it? A second: would colleagues accept "not shared" refusals often enough for a twin to be useful, or does the grant model need facet-level grants (a schema change, `docs/research/twin/01-current-state.md` G1)?

## Notes
DigitalMe is an internal pilot, not a product; Autopilot's preview stage differs between sources (Frontier early access versus private preview). MC1539004 was read on mc.merill.net, not the admin centre. The post gives the label's placement but not its wording, does not mention an approval step before replies (it says replies can be surfaced "without human intervention"), and does not say whether DigitalMe uses Entra Agent ID or Agent 365.

Merged on 2026-12-05 from a second note on the same sources written the same day (`microsoft-digitalme-entra-agent-id.md`, now deleted), which added the Entra Agent ID overview page, the moderation-time and message figures, and the Entra issuer and `twin_ask` borrowings. The two notes did not disagree on any fact: one quoted the label's placement, the other said the post gives no label wording, and the post, reread on 2026-12-05, bears out both. The DigitalMe figures and the Entra page's dates were rechecked against the post and the overview page the same day.

Related notes: `repo-ms-copilot-memory-purview.md` (Copilot memory and Purview, the memory side of the same vendor stack).
