# Tools

Draft (card E8.19, phase A): this file will be generated from the agent profile's tool list by `make skill` once card E8.18 has merged, and a test will fail when it differs from what the script writes. Until then it lists the agent profile's tools by group.

## Orientation and recall

- `memory_context`: who you act as, your authority, the scopes you see, the policy, the tools listed, the limits. First call of every session.
- `memory_read`: recall by query (optional `at`). Items arrive in `<engram:memory>` tags; the result carries the `read_id`.
- `memory_get`: one item by id, through the read filter.

## Writing

- `memory_check`: the decision a write would get; stores nothing.
- `memory_write`: one fact (`scope`, `content`, `class`, `confidence`, optional `ref`, `valid_to`, `supersedes`).
- `memory_supersede`: the supersession plan for an item; with `accept`, each close written through the gate.

## Audit

- `memory_explain`, `memory_why_not`, `memory_who_can_read`, `memory_events`, `memory_findings`, `memory_lint`, `memory_sources`, `memory_lineage`, `memory_conflicts`, `memory_diff`.

## Policy

- `memory_policy`, `memory_simulate`, `memory_policy_test`, `memory_policy_diff`.

## Governance (delegated authority)

- `memory_approvals`, `memory_approve`, `memory_reject`, `memory_grants`, `memory_promote`, `memory_procedures`, `memory_procedure_check`, `memory_procedure_admit`, `memory_resolve_finding`, `memory_resolve_conflict`, `memory_retain`, `memory_export`, `memory_distill`.
