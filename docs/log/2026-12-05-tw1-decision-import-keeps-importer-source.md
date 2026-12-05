---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW1
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0004-provenance-and-source-trust.md
  - docs/decisions/0021-twin-scopes-and-grants.md
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0062-cli-operations-through-mcp.md
  - docs/tasks/TW1.md
supersedes: none
---

**What.** An imported row's kind is the least trusted of its claim, `import` and the importer's own source; decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** The probe showed an agent's import recorded `import`, which decision D4 does not cover. Keeping the importer's source makes the import `model` content, so every rule for model content applies with no new rule, and a person's import at the CLI is unchanged.

**Result.** Two alternatives rejected. Refusing a delegated owner's acceptance would close this path only, take from the agent an act ADR 0060 gives it on held writes, and leave the row mislabelled `import`. Refusing delegated grants on session-imported content would need a new rule reading the log for who imported, and a person's later grant would still pass. ADRs 0004, 0021, 0049 and 0062 amended.

**Consequence.** `memory_import` is the agent's content act under every authority.
