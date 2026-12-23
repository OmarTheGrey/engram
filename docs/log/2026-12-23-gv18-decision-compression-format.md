---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/cut.ts
supersedes: none
---

**What.** A cut file is one JSON document, keys in a fixed order, compressed with zstd from Node's own zlib at level 12 with its content checksum; where Node lacks zstd, gzip at level 9 with the header's operating system byte set to 255 and no time. The reader tells them apart by magic number.

**Why.** The card asks for Node's zlib, zstd where Node 24 offers it (it does, 24.14), and deterministic bytes. A fixed level and no time make the bytes depend only on the document; zlib writes the build platform into gzip's header, so that byte is normalised. The checksum turns a truncated file into a decompression error named `file`. Under the lead's delegation of 2026-12-03.

**Result.** Two logs running the same operations seal byte-identical segments (segments.test.ts).

**Consequence.** A codec change is a file-version change.
