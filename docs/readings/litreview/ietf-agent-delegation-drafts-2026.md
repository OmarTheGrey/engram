---
id: ietf-agent-delegation-drafts-2026
title: "OAuth token exchange and the 2026 IETF drafts on agent identity and delegation (RFC 8693, identity chaining, ID-JAG, WIMSE AIMS, AAuth)"
authors: IETF OAuth and WIMSE working groups and individual authors (Parecki, McGuinness, Campbell; Kasselman et al.; Rosenberg; Ni et al.; Senarath)
venue: RFC 8693 (2020) and Internet-Drafts, 2025 to 2026
year: 2026
tier: new
topics: [twin, identity, authorization, delegation]
engram: [twin, plane]
code: none found
sources_read: [https://www.rfc-editor.org/rfc/rfc8693.html, https://datatracker.ietf.org/doc/draft-ietf-oauth-identity-assertion-authz-grant/, https://datatracker.ietf.org/doc/draft-ietf-oauth-identity-chaining/, https://datatracker.ietf.org/doc/draft-ietf-wimse-aims/, https://datatracker.ietf.org/doc/draft-rosenberg-oauth-aauth/, https://datatracker.ietf.org/doc/draft-oauth-ai-agents-on-behalf-of-user/, https://datatracker.ietf.org/doc/draft-ni-wimse-ai-agent-identity/]
---

## Claim
The stable tool for "an agent acting for a person" is RFC 8693: a token can say who the subject is and, through the `act` claim, who is acting for them. Everything agent-specific beyond that is still a draft, and of the drafts only identity chaining is near publication.

## Method
Read RFC 8693's sections 1.1, 4.1 and 4.4 and each draft's datatracker page (revision, date, stream, status) with a summary of its mechanism. Draft bodies were read only as far as the summaries needed.

## Key numbers
- RFC 8693, January 2020, Standards Track. `act`: "a means within a JWT to express that delegation has occurred", nested for chains. `may_act`: "one party is authorized to become the actor". Delegation versus impersonation: "principal A still has its own identity separate from B".
- draft-ietf-oauth-identity-chaining: revision 17, 2026-07-19, in the RFC Editor queue; token exchange plus RFC 7523 across trust domains.
- draft-ietf-oauth-identity-assertion-authz-grant (ID-JAG): revision 06, 2026-10-30, OAuth working group document, Standards Track intended; uses RFC 8693 to obtain the grant and RFC 7523 to present it. Authors from Okta and Ping Identity and one independent.
- draft-ietf-wimse-aims: revision 01, 2026-11-02, WIMSE working group document, Informational; replaces draft-klrc-aiagent-auth. Agent identity as `client_id`, the user as `sub`; durable tamper-evident audit with agent identifier, delegated subject, resource, action and timestamp.
- draft-rosenberg-oauth-aauth-02 (2026-11-01), draft-ni-wimse-ai-agent-identity-04 (2026-10-27): individual drafts, no standing. draft-oauth-ai-agents-on-behalf-of-user-02 (2025-08-25): expired.

## What Engram borrows
For `twin_ask` (`docs/research/twin/06-ingestion-and-interop.md`, TW-ASK-5): when a colleague's agent asks, the token's `sub` maps to the colleague's actor (ADR 0042) and the `act` chain is recorded beside the event in `event_attestations`, never used to widen. AIMS's audit fields are already an event plus its attestation row.

## What Engram does differently
These documents decide who may call an API. Engram decides, per item, what that caller may read; the person's grants, not token scopes, are the authority (ADR 0042 decision 3).

## Risk to our claims
If the industry settles on an agent-identity format Engram cannot map to `(iss, sub)`, the subjects file is the wrong abstraction; today every draft still produces an ordinary JWT with `iss` and `sub`.

## Open question
When a twin itself asks another twin (G7 in `docs/research/twin/01-current-state.md`), should Engram mint an RFC 8693 token with `act` for the asking twin, which would make Engram a token issuer, against ADR 0042's "resource server only"?

## Notes
The OpenID Foundation's "Identity Management for Agentic AI" (2025-10-07, arXiv 2510.25819) argues for profiles of existing standards over new agent identity systems; seen only through its announcement.

Related notes: `repo-mcp-2026-mrtr-enterprise-auth.md` (MCP's Enterprise-Managed Authorization, which uses ID-JAG).
