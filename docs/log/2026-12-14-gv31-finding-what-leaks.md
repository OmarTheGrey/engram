---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** What report mode found, without the option: an event's `seq` on 52 of the 85 routes (every answer carrying an event or an attestation), a side row's `set_seq` or `declared_seq`, the audit statement's chain head, checkpoint and subject digest, a class reason's `at seq N`, seq-addressed requests (`after`, `seqs`, a diff point as a seq), and the four kept cases of the decision entries.

**Why.** `appendEvent` gives the next integer; the chain head hashes every event.

**Result.** A structural test reads each route's response schema and requires every `seq` or `*_seq` field to be removed under the option: it found seven fields the list lacked (on the consent withdrawal and seen mark, a withhold's release, conflicts, two review-first mark routes, notices). Once the kit named the asker's own opt-out and withhold, two of them differ in report mode; the eleven entries no pair reaches are named, each with why, in the test's UNEXERCISED list.

**Consequence.** A route added with an event in its answer fails until listed.
