---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW38
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0042-verified-actors.md
  - docs/decisions/0060-mcp-agent-profile.md
  - docs/decisions/0062-cli-operations-through-mcp.md
  - docs/log/2026-12-05-tw1-finding-delegate-mints-trusted-key.md
supersedes: none
---

**What.** A key an agent makes cannot outrank the agent; decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** Under delegated authority the key tool minted keys whose writes a server recorded as the person's own content.

**Result.** A delegate key is an agent's credential: a server records its content acts as `model` and its governance acts as `user`, attested delegated, by each route's `acts`, one list with the MCP tools. The key tool mints only a model key, the import actor's model key or a delegate key. Rejected: refusing every key from an agent session, which breaks the lead's instruction that the MCP leave nothing to the user; refusing every content write made with a delegate key, which breaks a harness writing with it, where recording it as the model's keeps every rule for model content.

**Consequence.** ADRs 0042, 0060 and 0062 amended.
