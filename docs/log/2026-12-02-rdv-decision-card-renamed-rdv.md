---
date: 2026-12-02
author: claude-agent
type: decision
card: RDV
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/RDV.md
supersedes: docs/log/2026-12-02-rdv-finding-card-file-is-folder-readme.md
---

**What.** The card is renamed from README to RDV ("README, features and the TUI video"), and its file moves from `docs/tasks/README.md` to `docs/tasks/RDV.md`.

**Why.** The orchestrating session decided this under the lead's delegation on 2026-12-02. A card file named README.md would become the readme GitHub shows for `docs/tasks/`, as the superseded finding records.

**Result.** `git mv` moved the card file and the twelve log entries (now `2026-12-02-rdv-*`, card field `RDV`). The card id was replaced in the card's title, in the comments of `tui-video.ts`, `video.test.ts`, `validate.ts` and `validate-policy.test.ts`, in the AGENTS.md and CLAUDE.md line for `make tui-video`, and in PR.md. The finding is now RDV-1. The superseded finding keeps its original text, with its evidence path updated.

**Consequence.** `docs/tasks/` has no README, and its folder view on GitHub is the list of cards as before.
