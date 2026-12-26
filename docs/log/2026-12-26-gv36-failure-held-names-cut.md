---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/out.ts
  - packages/gateway/test/out.test.ts
supersedes: none
---

**What.** A tool named `list_files` reached a client as `s`, for any upstream key that begins with s.

**Why.** The redactor held back the last letter of every string that could begin the key and sent it later. A client joins a reply's words, but keeps the first or the last of a name or an id.

**Result.** Only the texts clients join are held now; a name, an id or a type is sent whole, redacted in its event. Tested through the openai library's own stream helper, for names ending in each beginning of the key.

**Consequence.** A key split over two events of a name is not caught, and the README says so. The property passed because the test joined every text itself, as no client does.
