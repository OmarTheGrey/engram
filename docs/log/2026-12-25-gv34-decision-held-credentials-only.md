---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/server/src/keys.ts
  - packages/server/src/workspace.ts
  - packages/server/src/app.ts
  - packages/cli/src/serve.ts
supersedes: none
---

**What.** Core takes actors; only the server turns ids into actors, from the credentials it holds: its key file's active keys and its subjects file. An id held with several memberships or levels resolves to each, and every one must read an item. Where a workspace holds no credentials (in process, `engram serve --insecure-loopback`, `engram mcp` over stdio) the key file `--audience-keys` names is the directory; it authenticates nothing and is refused beside credentials and over `--server`.

**Why.** A caller describing a member's memberships could widen the answer; taking the union of an id's keys would too, so the intersection is used. Without a credential-less directory the card's offline demonstration (`engram guard --audience`) could not run.

**Result.** `AudienceDirectory` is the seam card GV33's members file joins.

**Consequence.** A revoked or expired key's actor stops resolving at once.
