---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
supersedes: none
---

**What.** On NTFS an edit written through a memory map, the file's size kept, moves neither the file's modification time nor its change time. The stamp had not moved 75 seconds after the map was closed.

**Why.** The design had supposed such an edit showed once the map was closed.

**Result.** Of the three misses reasoned beforehand, one is worse than thought, one is real (every time put back by the system's own call), and one did not appear: a program that still held the file open was seen. Ordinary edits, renames and swaps are all seen.

**Consequence.** Above 1,000 files such an edit is found only by a file being read again. ADR 0077 states the longest wait, and doctor counts the edits found so. At or below that size nothing is missed. No unjudged word is ever returned: a read gives the plane's copy.
