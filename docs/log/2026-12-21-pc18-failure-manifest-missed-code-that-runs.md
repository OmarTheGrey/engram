---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - research/tests/import_graph.mjs
supersedes: none
---

**What.** The freeze manifest left out code that runs. Probe P3: `research/scripts/__init__.py` runs on `from scripts.results_io import ...` and was not covered. Probe P4: `packages/runner/src/journal.ts` (`forEachJsonl`, imported by `h1-rows.ts`) is an import of an import, beyond the one level walked. `@engram/bench`, whose MEM-INV-Bench loader gives each case its scenario, was skipped as a package import.

**Why.** The Python walk followed module names but not the packages Python runs first; the TypeScript walk stopped at one level and at any specifier not starting with a dot. The documents said "every file".

**Result.** Both walks now reach what runs: parent `__init__.py` files and relative imports in Python; transitive TypeScript value imports into workspace packages. Tests build the real graphs (Python's `sys.modules`, Node's resolver) and fail on a reached file outside the manifest; they failed on the old code (1 and 223 files missed).

**Consequence.** The manifest grows from 42 to 268 files.
