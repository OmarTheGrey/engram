---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/deps.md
  - pnpm-lock.yaml
supersedes: none
---

**What.** The install size of node-llama-cpp on Windows.

**Why.** The review found that the deps row left out `@node-llama-cpp/win-arm64`.

**Result.** A Windows x64 install pulls five prebuilt packages: `win-x64` 33 MB, `win-x64-vulkan` 73 MB, `win-x64-cuda` 185 MB, `win-x64-cuda-ext` 390 MB and `win-arm64` 12 MB (its package.json lists `cpu: ["arm64", "x64"]`), 693 MB in all, 735 MB with node-llama-cpp itself. The deps row now names all five.

**Consequence.** A clone costs that much more disk; pnpm's store shares it across worktrees.
