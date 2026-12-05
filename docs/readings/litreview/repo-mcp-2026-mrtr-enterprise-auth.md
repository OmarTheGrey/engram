---
id: repo-mcp-2026-mrtr-enterprise-auth
title: "MCP 2026-07-28 for a twin: Multi Round-Trip Requests, deprecated Sampling, server identity, tasks extension, Enterprise-Managed Authorization"
authors: Model Context Protocol project
venue: specification repository and ext-auth extension repository, 2026
year: 2026
tier: new
topics: [twin, mcp, authorization, protocol]
engram: [twin, plane]
code: https://github.com/modelcontextprotocol/ext-auth (MIT, 185 stars, pushed 2026-12-04)
sources_read: [gh api repos/modelcontextprotocol/modelcontextprotocol/contents/docs/specification/2026-07-28/changelog.mdx, gh api repos/modelcontextprotocol/modelcontextprotocol/contents/docs/extensions/auth/enterprise-managed-authorization.mdx]
---

## Claim
The 2026-07-28 revision removes server-initiated requests (elicitation, sampling) in favour of Multi Round-Trip Requests, deprecates Sampling, Roots and Logging, makes tasks an extension and adds `server/discover` for server identity; a separate Enterprise-Managed Authorization extension lets a company identity provider control which MCP servers an employee's client may reach. Note `repo-mcp-spec-2026-07-28` covers statelessness and the base authorization model; this note covers what matters for a twin answering colleagues.

## Method
Read the changelog's major, minor and deprecated sections and the extension's overview page. The extension's normative text in the ext-auth repository was not read.

## Key numbers
- Nine numbered items under "Major changes", twelve under "Minor changes" and four under "Deprecated" (`docs/specification/2026-07-28/changelog.mdx`, the "Key Changes" page, counted from those three sections on 2026-12-05; the fourth deprecation is OAuth 2.0 Dynamic Client Registration).
- Major change 3: servers MUST implement `server/discover` "to advertise their supported protocol versions, capabilities, and identity".
- Major change 7: Multi Round-Trip Requests replace `roots/list`, `sampling/createMessage` and `elicitation/create`; a server returns `resultType: "input_required"` with `inputRequests`, and the client retries with `inputResponses`.
- Major change 6: tasks move to the extension `io.modelcontextprotocol/tasks`, polling with `tasks/get`, input with `tasks/update`, no `tasks/list`.
- Deprecated 1: Roots, Sampling and Logging; the suggested migration for Sampling is "integrate directly with LLM provider APIs".
- Enterprise-Managed Authorization (`io.modelcontextprotocol/enterprise-managed-authorization`): the client obtains an Identity Assertion JWT Authorization Grant (ID-JAG) from the enterprise IdP and exchanges it at the MCP server's authorization server.

## What Engram borrows
`twin_ask` (`docs/research/twin/06-ingestion-and-interop.md`, TW-ASK-1) is a plain tool: it cannot rely on Sampling to borrow the asker's model, so its default returns evidence and the asker's agent writes the prose. MRTR is how the tool asks the asker to narrow a question. An enterprise IdP issuing ID-JAG-based tokens fits ADR 0042's subjects file (issuer and subject mapped to an actor) with configuration only.

## What Engram does differently
Engram never lets the token decide what the asker reads: the plane's grants do. The IdP decides who may reach the server; the person decides, item by item, what a colleague sees.

## Risk to our claims
ADR 0060's agent profile and RV5's HTTP design predate statelessness; a twin tool that kept per-session state would sit on the deprecated side.

## Open question
Should the owner's approval before an answer (an "ask first" grant) be modelled as an MRTR round trip to the asker that waits on the owner, or as an A2A `TASK_STATE_AUTH_REQUIRED` task, or kept out of the protocol entirely?

## Notes
The extension repository is MIT per gh api; the specification repository's licence is an MIT to Apache-2.0 transition (note `repo-mcp-spec-2026-07-28`). The `oauth-client-credentials` extension also exists in `docs/extensions/auth/` and was not read.

Related notes: `repo-mcp-spec-2026-07-28.md` (the earlier note on the same revision: statelessness and the base authorization model); `ietf-agent-delegation-drafts-2026.md` (the ID-JAG draft this extension builds on).
