---
id: repo-workplace-personal-context
title: Personal context and voice drafting in Google Workspace, Glean, Slack, Atlassian Rovo, Zoom and Grammarly
authors: Google; Glean; Slack (Salesforce); Atlassian; Zoom; Grammarly; Writer (vendor documentation)
venue: vendor documentation, read 2026-12-05
year: 2026
tier: new
topics: [twin, competitor, governance, retention]
engram: [twin, govern]
code: none found
sources_read: [https://workspace.google.com/blog/product-announcements/introducing-workspace-intelligence, https://knowledge.workspace.google.com/admin/gemini/control-workspace-intelligence, https://docs.cloud.google.com/gemini/enterprise/docs/personalization, https://support.google.com/mail/answer/15464729?hl=en, https://knowledge.workspace.google.com/admin/users/delete-or-remove-a-user-from-your-organization?hl=en, https://workspaceupdates.googleblog.com/2025/09/ask-gemini-in-google-meet.html, https://docs.glean.com/user-guide/assistant/memory-personalization, https://docs.glean.com/administration/assistant/configuration/memory-personalization, https://www.glean.com/enterprise-context/personal-graph, https://docs.glean.com/administration/agent-identity/overview, https://slack.com/intl/en-gb/help/articles/52916888307091-Build-your-Slackbot-memory, https://slack.com/trust/ai-principles, https://support.atlassian.com/rovo/docs/what-is-rovo-memory-management/, https://www.atlassian.com/blog/company-news/closing-the-ai-context-gap, https://support.atlassian.com/studio/docs/understand-rovo-agent-accounts/, https://www.zoom.com/en/blog/avatars/, https://library.zoom.com/ai/ai-whitepaper/user-transparency-and-notice.md, https://fortune.com/2024/06/05/zoom-founder-eric-yuan-digital-ai-twins-attend-meetings-for-you/, https://support.grammarly.com/hc/en-us/articles/23153676821773-Introducing-voice-features, https://support.writer.com/articles/4354376534-how-to-set-up-and-use-your-personal-voice-profile]
---

## Claim
The work platforms ship the ingredients of a twin (personal memory, permission-trimmed retrieval, drafts in the user's tone, agents that act) but not a twin that answers others as the person. Their memory is private to the user by default, and what happens to it when the user leaves is stated only by Glean.

## Method
Documentation pages read on 2026-12-05 for: sources ingested, actions, who controls memory (user, admin), disclosure, leaver handling, pricing. Zoom's 2024 "digital twin" statements were checked against shipped features.

## Key numbers
- Glean: up to "5 different profiles" of communication style (Personal Graph page); "When a user is deleted from your organization, their memory data is also deleted" (admin memory page, re-read 2026-12-05).
- Atlassian: "your agents get 44% better answers using 48% fewer tokens based on our internal benchmarking" (vendor claim, internal benchmark, method not given; Atlassian blog of 7 July 2026, section "Teamwork Graph CLI: Now generally available", https://www.atlassian.com/blog/company-news/closing-the-ai-context-gap; re-read 2026-12-05).
- Slack: Business+ caps Slackbot at 15 messages per user per week (pricing page).
- Google: Gemini Enterprise users "can't disable the memory feature" (personalisation page).
- Writer: "Provide at least 300 words total (500+ words recommended)." (vendor documentation, a product requirement rather than a performance claim; step 2 under the heading "Create a voice from examples (recommended)", https://support.writer.com/articles/4354376534-how-to-set-up-and-use-your-personal-voice-profile; re-read 2026-12-05).

## What Engram borrows
- Glean's and Rovo's "Only you can see your memories" and admins "can't view": the person scope's no-default-reader rule matches the market (ADR 0021).
- Rovo's agent account crediting ("Anything the agent creates, edits, or updates will be credited to the agent") and Glean's agent identity as the bar for telling a twin's act from the person's (G2 in `docs/research/twin/01-current-state.md`).
- Gmail Suggested Replies and Glean style profiles show style is learned passively from sent text; a style profile in Engram would be model content in the person scope, never grantable (`packages/pi-package/profiles/twin.yaml`).
- Zoom's avatar watermark as the precedent for labelling a likeness (TW-GOV-7).

## What Engram does differently
These memories are per product and per tenant; Engram is one governed memory across stores and harnesses, with a role scope that survives the person.

## Risk to our claims
Slack imports memory from ChatGPT or Claude, and Glean serves memory to other assistants over MCP; portability and cross-tool memory are no longer distinctive. Engram's distinction is the governed decision, not the plumbing.

## Open question
Since Google deletes untransferred data when a user is removed and says nothing about Gemini memory, is a leaver's AI memory treated as mailbox data, and could an employer recover it for a successor?

## Notes
Zoom has not shipped a twin that attends in the user's place: avatars mirror a live user with "Your camera needs to be on". Leaver handling is unaddressed on the Slack, Rovo, Zoom and Grammarly pages read. Failed: Gemini Enterprise pricing page truncated; Superhuman help page 403.

Related notes: `repo-glean-credal-agent-governance.md` (the earlier note on Glean's agent governance features; this note covers Glean's personal memory and Personal Graph).
