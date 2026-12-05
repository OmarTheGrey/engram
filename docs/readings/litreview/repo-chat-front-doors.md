---
id: repo-chat-front-doors
title: Front doors for asking a twin where colleagues are (Slack Bolt in Socket Mode, the Teams SDK, discord.js, mail by imapflow and nodemailer, A2A's JavaScript SDK)
authors: Slack, Microsoft, discord.js, Postal Systems, nodemailer and A2A project maintainers
venue: repositories, npm and vendor documentation, verified 2026-12-05
year: 2026
tier: new
topics: [twin, interop, integration, typescript]
engram: [twin, govern]
code: https://github.com/slackapi/bolt-js
sources_read: [gh api repos/slackapi/bolt-js, microsoft/teams.ts, discordjs/discord.js, postalsys/imapflow, nodemailer/nodemailer, a2aproject/a2a-js, a2aproject/A2A, a2aproject/a2a-samples; npm @slack/bolt, @microsoft/teams.apps, discord.js, imapflow, nodemailer, @a2a-js/sdk; bolt-js examples/socket-mode/README.md; https://docs.slack.dev/apis/events-api/using-socket-mode/; https://microsoft.github.io/teams-sdk/typescript/getting-started/running-in-teams; teams.ts README; A2A docs/specification.md (section on agent card signing); a2a-js README; a2a-samples number_guessing_game and any_agent_adversarial_multiagent READMEs]
---

## Claim
A twin can be asked in Slack from a laptop with no public URL, by a bot in Socket Mode holding two tokens; Teams needs a tenant that allows custom apps and a public tunnel; mail needs only an account; and A2A's JavaScript SDK now implements the 1.0 specification with signed agent cards, though no TypeScript sample shows two agents negotiating.

## Method
Read on 2026-12-05. Slack's Socket Mode replaces the request URL with a WebSocket the app opens, using a bot token and an app-level token with `connections:write`; Socket Mode apps are not allowed in the public Slack Marketplace. The Teams SDK creates a Teams-managed bot with no Azure subscription, but the local server must be reachable over HTTPS through a tunnel; the Microsoft 365 Agents Playground runs locally for testing. A2A section 8.4: a card may be signed with JWS after JCS canonicalisation (RFC 8785) with the `signatures` field excluded; the protected header carries `alg` and `kid`. The samples repository has a Python `number_guessing_game` in which local agents negotiate with no model, and an adversarial attacker and defender pair.

## Key numbers
- `@slack/bolt` 5.2.0 (2026-12-04), MIT, Node 20 or later; bolt-js 2,953 stars.
- `@microsoft/teams.apps` 2.2.1 (2026-11-10), MIT, Node 22.12 or later; teams.ts 108 stars.
- discord.js 14.28.1, Apache-2.0, 26,841 stars.
- imapflow 2.12.2, MIT; nodemailer 10.6.3, MIT-0.
- `@a2a-js/sdk` 1.3.0 (npm 2026-09-29), Apache-2.0, implements specification v1.0.0; A2A specification release v1.0.1 (2026-05-28).

## What Engram borrows
Proposals TW52 and TW53 in `docs/research/twin/07-integration-reopened.md`: a Slack door in Socket Mode mapping each Slack user to a verified Engram actor through the keys file, and an A2A facade with a signed card for twin to twin questions; the local chat page in the inspector stays the door for a live room.

## What Engram does differently
A chat bot normally answers as a service account with everything it can see; the Engram door asks the plane as the mapped colleague, so the bot's own reach adds nothing.

## Risk to our claims
A Slack user id proves a Slack account, not a verified Engram actor; the mapping must be made by the colleague once with their own key, or a workspace admin could impersonate a colleague to the twin.

## Open question
Can the Agents Playground stand in for Teams in a demonstration without a tenant (not stated on the pages read)?

## Notes
discord.js token and gateway facts were not re-read today.
