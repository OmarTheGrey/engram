---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV23
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/export/otel.ts
  - packages/core/test/unit/export/otel.test.ts
  - packages/server/test/guard-spans.test.ts
  - docs/decisions/0043-decision-export-egress.md
supersedes: none
---

**What.** A guard's decision span is followed by five child spans, `engram.guard.<stage>`, laid end to end from the decision's time to the microsecond, each id the first 16 hex digits of sha256(event id, stage). A child carries the event id and the stage's name, place and time, nothing else. The decision span keeps card GV1's `engram.guard.<stage>_ms` attributes, and its end moves to the last stage's end. ADR 0043 gains a dated amendment.

**Why.** Card GV2's harness reads the decision span's attributes, so they stay; a child without them is never taken for a guard. Ids derived from the event keep a span the same on every export (ADR 0043, decision 2). A child that copied actor or scope would add nothing the parent lacks.

**Result.** The JSONL and OTLP sinks carry one tree; the OTLP sink sends nanosecond times.

**Consequence.** `DecisionSpanShape` gains an optional `parent_span_id`.
