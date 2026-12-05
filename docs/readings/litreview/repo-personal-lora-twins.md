---
id: repo-personal-lora-twins
title: Personal models by LoRA in December 2026 (WeClone, Second Me's L2, Doppelganger, the LLM Twin course) and how a local adapter is trained, served and removed
authors: WeClone, Mindverse, Doppelganger, Decoding ML maintainers; Unsloth, LLaMA-Factory, llama.cpp, node-llama-cpp and Ollama maintainers
venue: GitHub repositories and tool documentation, verified 2026-12-05
year: 2026
tier: new
topics: [twin, methods, training, local]
engram: [twin, govern]
code: https://github.com/xming521/WeClone
sources_read: [gh api metadata and LICENSE of xming521/WeClone, mindverse/Second-Me, NotYuSheng/Doppelganger, itsdecodingai/llm-twin-course, unslothai/unsloth, hiyouga/LlamaFactory, withcatai/node-llama-cpp, ollama/ollama, locuslab/open-unlearning; WeClone README, docs/en/installation.md, docs/en/finetune.md, weclone/core/PII/pii_detector.py, weclone/prompts/memory_organization.py, weclone/server/mcp.py; Second Me lpm_kernel/L2/train_for_user.sh, merge_lora_weights.py, lpm_frontend training page (grep), deployment guide on secondme.gitbook.io; Doppelganger README, docs/evaluation.md, docs/redaction.md; llm-twin-course README and docker-compose.yml; https://unsloth.ai/docs/get-started/fine-tuning-for-beginners/unsloth-requirements; LlamaFactory README; node-llama-cpp src/evaluator/LlamaContext/types.ts; ollama server/create.go at v0.40.21 and v0.30.0]
---

## Claim
A personal LoRA adapter of a small open model can be trained on a consumer NVIDIA GPU and served in process from Node on Windows, but no open tool removes one item from it, so the only honest erasure is to delete the adapter and retrain without the item.

## Method
Read on 2026-12-05. WeClone fine-tunes Qwen2.5-7B-Instruct with LoRA through LLaMA-Factory and now also builds a "life portrait" whose facts carry one of four sensitivity levels (`public`, `normal`, `private`, `sensitive`, assigned by a model, "when unsure, take the higher level") and serves them to assistants by level and domain over a small MCP server. Second Me's L2 is LoRA (`train_for_user.sh`: `--lora_r 8 --lora_alpha 16 --lora_target_modules "all-linear"`), merged by `merge_lora_weights.py` and converted to GGUF, with Qwen2.5 0.5B to 7B offered by RAM size. Doppelganger trains with LLaMA-Factory and ships a deterministic stylometry and an evaluation protocol (held-out conversations, chrF, a blind two-choice test with a p-value against a coin flip). The LLM Twin course runs on MongoDB, RabbitMQ and Qdrant under Docker and trains on AWS SageMaker. For serving, node-llama-cpp loads adapters per context (`lora: { adapters: [{ filePath, scale }] }`), and `llama-server` takes `--lora` with a per-request scale; Ollama's `server/create.go` at v0.40.21 returns "LoRA adapters are no longer supported".

## Key numbers
- WeClone: AGPL-3.0, 18,451 stars; "about 16GB of VRAM" for 7B LoRA and "about 6GB" for 4-bit QLoRA; "Windows has not been tested thoroughly, so WSL2 is recommended".
- Second Me: Apache-2.0, 15,706 stars, last push 2025-09-30; 0.5B "8GB+ RAM Recommended" up to 7B "64GB+"; deployment guide says "Windows not tested".
- Doppelganger: MIT, 18 stars, last push 2026-11-07; ingestion runs on Windows from `setup.bat`, training needs CUDA.
- Unsloth (core Apache-2.0, Studio AGPL-3.0, 80,933 stars): minimum VRAM for QLoRA 4-bit 3B 3.5 GB, 7B 5 GB, 8B 6 GB; LoRA 16-bit 3B 8 GB, 8B 22 GB (its requirements page).
- LLaMA-Factory (Apache-2.0, 76,407 stars): QLoRA 4-bit 7B 6 GB, estimated (README table).
- node-llama-cpp 3.22.4 (MIT, 2026-11-25) ships prebuilt Windows CPU, CUDA and Vulkan builds.
- OpenUnlearning (MIT, 632 stars) is a benchmark of approximate unlearning methods; no training-time figures were found in the documents read.

## What Engram borrows
Proposal TW57 in `docs/research/twin/07-integration-reopened.md`: an adapter trained only on items whose grants already cover every reader it will serve, with a training manifest of item ids, registered as a bounded component, deleted whole at offboarding and retrained after any erasure of a source item, the receipt saying "adapter deleted and retrained", never "item removed". WeClone's four levels as a default vocabulary for TW11 and TW20; Doppelganger's stylometry and evaluation protocol for TW19 and a voice proposal.

## What Engram does differently
These projects train on everything the person exported; Engram would train only on what the plane already lets every reader of the adapter see, so the adapter can reveal nothing beyond the grants that fed it.

## Risk to our claims
An adapter generalises: it can produce text that no single granted item contains, so "never beyond the grants" holds for its training data, not for every sentence it writes; answers from it still need the citation check of TW17.

## Open question
On a laptop without an NVIDIA GPU, is a CPU-trained 0.5B adapter good enough to show anything a profile prompt does not?

## Notes
Training times were not stated in any document read. Unsloth's Studio UI is AGPL-3.0 while its core is Apache-2.0.
