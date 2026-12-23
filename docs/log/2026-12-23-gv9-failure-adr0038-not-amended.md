---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - docs/architecture.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The first fix pass made the label two committed parts of the chain's skeleton (`LABEL_PARTS`) and gave the verifier a `links` exception for them, but recorded this only in ADR 0002's amendment. ADR 0038 decision 2, which lists the committed parts "exactly", and `docs/architecture.md` still named four parts.

**Why.** The amendment was written where the schema change lives, not where the chain's boundary is decided.

**Result.** ADR 0038 gains a dated amendment (committed only when held, dropped by redaction, the verifier's rule, older binaries reporting FAILED at `links`) and a pointer in decision 2; the architecture document, the chain.ts and redact.ts headers and consistency.md (rows L14, E15 and the 0038 decisive line) now agree with the code.

**Consequence.** A reader of ADR 0038 sees the chain's real erasure scope.
