---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW31
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/subject-export.test.ts
  - packages/cli/test/import-export.test.ts
  - packages/cli/src/import/bundle.ts
supersedes: none
---

**What.** Before the fix pass, a subject bundle exported, imported by the person at a terminal into a fresh workspace and exported again raised two classes: four adopted memories and sam's statement in dana's scope came back `provided`; inferred rows stayed inferred, kept by their `model` kind. A second probe found the step first offered for an adopted memory, saving it again under its id, fails on the files adapter, which holds a found file without Engram metadata read only.

**Why.** Can the round trip raise a class?

**Result.** The import now marks such rows, and the round-trip test asserts no class rises (all come back equal). The step names saving the text as a new memory of the person's own, which works on any store; the found record stays `adopted`.

**Consequence.** A version 1 bundle, with no classes, still imports another's statement as the importer's; `docs/bundle.md` says so.
