---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/registry.test.ts
supersedes: none
---

**What.** Listing `erase` under the shared store options heading failed two registry tests.

**Why.** The heading is one of main's HELP lines, which the registry test keeps byte for byte.

**Result.** The entry lists in no shared heading, and its own section names the store flags.

**Consequence.** Nothing else.
