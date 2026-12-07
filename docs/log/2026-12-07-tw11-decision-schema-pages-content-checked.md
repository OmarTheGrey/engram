---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts\n  - packages/core/test/unit/log/sqlite-bytes.test.ts\nsupersedes: docs/log/2026-12-07-tw11-decision-schema-pages-apart.md
---

**What.** The review (F4): the schema-page exemption never inspected the unallocated bytes it excused, so a reused free page holding a dropped table's row could be excused. In a schema page's unallocated space the scan now excuses only a run of plausible stale cell pointers right after the pointer array, and byte runs that are substrings of the live schema SQL. Anything else counts as dirty.

**Why.** The receipt's check must not weaken. Stale DDL text holds no row content, and a stale pointer is two bytes of offset.

**Result.** The reviewer's probe (six canary rows, table dropped, schema regrown) is now a test and is reported dirty; on the old scanner it was excused. A log with every migration, reclaimed, still scans clean with a schema page excused.

**Consequence.** Later tables need no workaround.
