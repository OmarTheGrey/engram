---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/pi-extension/test/harness.ts
  - packages/pi-extension/test/temp-leak.test.ts
supersedes: none
---

**What.** The harness records each `engram-s05-*` folder it makes and removes them all in an `afterAll` it registers when a test file imports it, rather than per test or in each test file.

**Why.** Some files start a session in `beforeAll` (plane.test.ts) and resume a session in the same folder later (attacks.test.ts), so a removal per test would pull a folder from under its resume; editing ten test files to remove their own folders repeats one line ten times. Vitest isolates each file's modules, so the hook belongs to the importing file.

**Result.** The pi-extension project passes 262 tests; `removeSessionFolders`, the hook's body, is tested directly.

**Consequence.** A test file that imports the harness leaves no folder.
