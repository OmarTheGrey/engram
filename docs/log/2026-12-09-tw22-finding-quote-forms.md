---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/mail.ts
  - fixtures/ingest/mail/outlook-localised.mbox
  - packages/ingest/test/mail.test.ts
supersedes: none
---

**What.** The review found these quote forms passed the stripper: German "Am ... schrieb ...:", French Outlook "De : / Envoyé :", a bare "Sam Lee wrote:", an indented " On ... wrote:", an attribution wrapped over four or more lines, and "-----Ursprüngliche Nachricht-----".

**Why.** The rules knew English forms on one to three lines only.

**Result.** All six are cut, with Spanish, Italian, Dutch, Scandinavian, Finnish and Polish verbs and separators, an attribution joined over up to six lines; `outlook-localised.mbox` shows four localised replies staged without quotes. A bare "X wrote:" cuts only before a quotation.

**Consequence.** Still missed: a reply between quotations loses what follows a bare attribution; Japanese, Chinese, Russian and Arabic attributions; an HTML-only mail (nothing staged); a forward without a separator line.
