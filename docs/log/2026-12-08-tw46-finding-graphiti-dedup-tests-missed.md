---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/temporal.test.ts
  - docs/absorbed.md
supersedes: none
---

**What.** Graphiti at 736cc2a1 ships unit tests for its dedup helpers in `tests/utils/maintenance/test_node_operations.py`, and card TW46's first pass ported only its stated-time tests.

**Why.** Card TW46's step 1 asks for Graphiti's own cases where they exist; the review found the file.

**Result.** Ported: test_normalize_helpers, test_name_entropy_variants, test_has_high_entropy_rules, test_shingles_and_cache ("alice" gives ali, lic, ice), test_hash_minhash_and_lsh, test_jaccard_similarity_edges, the Joe-Michaels against Joe Michaels fuzzy match and three short-name cases. All pass on the port; the normal forms and entropy gate are now exported so they can be tested.

**Consequence.** The register row names the ported tests. A port should list the source's test files before writing its own.
