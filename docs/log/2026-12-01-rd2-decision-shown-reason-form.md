---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
  - packages/server/src/contract.ts
  - sdk/openapi.json
supersedes: none
---

**What.** The out-of-reach count is withheld from the reader by a fixed clause in place of the number, `ReadCounts.out_of_reach` made optional, and the stored reason left as it is.

**Why.** A zero would be false; dropping the clause would break the parser the inspector and the TUI use; changing the stored reason would move the log's bytes, which the runner's and telemetry's parsers read.

**Result.** One property ties the two forms; `make api` regenerated the contract; the inspector and the TUI print `Items outside the reader's reach are not counted for the reader.`

**Consequence.** A surface that needs the number reads the log, as the operator's audit, dogfood and OTLP exports do.
