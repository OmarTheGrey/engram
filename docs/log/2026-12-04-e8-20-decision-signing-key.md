---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/signing.ts
supersedes: none
---

**What.** One tool has no command: `engram_signing_key_create`, an Ed25519 key pair for checkpoints, audit reports and receipts, through node:crypto.

**Why.** Every signed artifact takes `--key <private.pem>`, which the CLI leaves to the operator's own tooling; an agent with no shell has none, so without the tool it could never sign, against the lead's instruction of no exceptions.

**Result.** The private half goes to an owner-only file, the public half beside it; the answer gives the paths and the base64 public key.

**Consequence.** A CLI command for it (`engram key signing` or similar) is a backlog row, so the TUI and the CLI keep parity.
