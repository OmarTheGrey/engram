## Card

E2.15 Provenance holds across rewrites, closes and imports.

## Plan

(a) Finding E14-F3: Plane.write and Plane.changeGrants refuse adding or widening a grant on an item any allowed version of which, or of the item it was promoted from, held model, compaction or external content (`engram/grant/held-untrusted`). (b) Card E9.8's finding: Plane.write caps every `import`-sourced write at the least trusted of the claim, the held kind and `import`; a write refused at the attested `import` stays refused. (c) Card L6's finding: a close (only valid_to changes) keeps the item's provenance; the gate judges it at the closer's own. The oracle learns (b) and (c) (second reviewer needed for `packages/core/src/oracle.ts` and `invariants.test.ts`). The stateful model drops the F3 relaxation and asserts its counter at zero. `docs/dogfood.md` limit 4 and the watch row corrected.

## Acceptance

Acceptance: `make test-invariants && make test-one T=packages/core/test/unit/plane/provenance-holds.test.ts`

## Evidence

A refused grant on a re-saved agent item (provenance-holds.test.ts, case 1):

```
op: write, decision: deny, policy_id: engram/grant/held-untrusted, item_id: 01920000-...-000000000001
reason: an earlier version of item ..., or of the item it was promoted from, held model content: no grant is added to an item that ever held model, compaction or external content ...
```

Guard reruns: `docs/log/2026-11-28-e2-15-measurement-guard-rows.md`.

## Log entry

docs/log/2026-11-28-e2-15-*.md (12 entries).

## Checklist

- [x] acceptance command passes locally
- [ ] make test passes (left to the orchestrator; core, cli, mcp, server and the other projects run once each)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (none)
- [x] AGENTS.md updated if a rule or command changed (none)
- [x] ADR added if a choice another card could have made differently (none; decisions logged)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)
