---
id: repo-a2a-v1-agent-card-signing
title: "A2A protocol 1.0: agent card fields, signed cards, extended cards and in-task authorization"
authors: A2A project (Linux Foundation); a2aproject/A2A and a2aproject/a2a-js
venue: open specification, v1.0.0 (2026-03-12) and v1.0.1 (2026-05-28)
year: 2026
tier: new
topics: [twin, protocol, identity, interop]
engram: [twin, plane]
code: https://github.com/a2aproject/a2a-js (Apache-2.0, 663 stars, pushed 2026-12-04; npm @a2a-js/sdk 1.3.0)
sources_read: [https://a2a-protocol.org/latest/specification/, gh api repos/a2aproject/A2A/releases, gh api repos/a2aproject/a2a-js (README), npm view @a2a-js/sdk]
---

## Claim
A2A 1.0 lets an agent publish a machine-readable card at `/.well-known/agent-card.json` that declares its skills and how a caller must authenticate, and lets the provider sign the card with JWS over a canonical JSON form. It deliberately leaves end-user identity to the transport layer. This note extends `repo-a2a-protocol` (written from press material) with the normative text.

## Method
Read the specification page in two parts (sections 3, 4, 7.6, 8.2, 8.4 and the OAuth flow definitions), the release list of the specification repository and the reference TypeScript SDK's README and npm metadata. Nothing was run.

## Key numbers
- Versions: the page lists 1.0.0 as latest, with 0.3.0, 0.2.6 and 0.1.0 before it; GitHub releases v1.0.0 on 2026-03-12 and v1.0.1 on 2026-05-28.
- AgentCard fields (section 4.4.1): `name`, `description`, `supportedInterfaces`, `provider`, `version`, `documentationUrl`, `capabilities`, `securitySchemes`, `securityRequirements`, `defaultInputModes`, `defaultOutputModes`, `skills`, `signatures`, `iconUrl`.
- AgentSkill fields (4.4.5): `id`, `name`, `description`, `tags`, `examples`, `inputModes`, `outputModes`, `securityRequirements`.
- Security schemes: API key, HTTP auth, OAuth2, OpenID Connect, mutual TLS; OAuth flows `authorizationCode`, `clientCredentials`, `deviceCode`, with `implicit` and `password` deprecated.
- Signing (8.4): JWS (RFC 7515) with `alg` and `kid` required in the protected header, `jku` optional; the payload is the card canonicalised by RFC 8785 after removing default-valued fields and excluding `signatures`.
- Transport bindings: JSON-RPC, gRPC, HTTP+JSON; clients send an `A2A-Version` header, an empty value reads as 0.3.
- `@a2a-js/sdk` 1.3.0 (2026-09-29) implements spec v1.0.0 with an opt-in v0.3 compatibility layer; its only dependency is jose.

## What Engram borrows
For an employee twin (`docs/research/twin/06-ingestion-and-interop.md`, TW-ASK-4): an optional facade publishing one skill ("ask this person's twin"), the security schemes ADR 0042 already supports (bearer API key, an external OIDC issuer), an extended card only for authenticated callers (`capabilities.extendedAgentCard`), and a card signed with the operator's Ed25519 key. `TASK_STATE_AUTH_REQUIRED` (7.6) is the shape for "the owner must approve before the twin answers".

## What Engram does differently
A2A moves tasks between agents and says nothing about what an agent may remember or reveal. Engram decides that in the plane: the card states who the twin is, never what a caller may read, and no card field widens a grant (ADR 0042 decision 3).

## Risk to our claims
A signed card proves origin, not truth; card text steers agent selection (note `2611.18887-seccard-agent-cards`). A twin's card must make no claim the plane does not enforce.

## Open question
Should a twin's card be public at all, or only the extended card behind credentials, given that the public card reveals that a named person has a twin?

## Notes
Section 8.4.1 and 8.4.2 differ slightly on which optional fields are kept before canonicalisation (the reader noticed the mismatch). Section 14.3 (well-known URI registration) was not in the fetched text; the path comes from section 8.2. Licence of the spec repository: Apache-2.0 per gh api.

Related notes: `repo-a2a-protocol.md` (the earlier note on A2A, from press material); `2611.18887-seccard-agent-cards.md` (agent card security).
