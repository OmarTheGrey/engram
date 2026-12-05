---
id: repo-local-speech-stack
title: Local speech for a spoken twin on Windows and Node, December 2026 (sherpa-onnx-node, Kokoro, Pocket TTS, Chatterbox, AudioSeal, consent designs)
authors: k2-fsa (sherpa-onnx); hexgrad (Kokoro); Kyutai (Pocket TTS); Resemble AI (Chatterbox, Perth); Meta FAIR (AudioSeal); Microsoft and ElevenLabs documentation for consent
venue: repositories, Hugging Face model cards, npm and vendor documentation, verified 2026-12-05
year: 2026
tier: new
topics: [twin, speech, local, consent]
engram: [twin, govern]
code: https://github.com/k2-fsa/sherpa-onnx
sources_read: [gh api repos/k2-fsa/sherpa-onnx, kyutai-labs/pocket-tts, hexgrad/kokoro, resemble-ai/chatterbox, resemble-ai/Perth, facebookresearch/audioseal, OHF-Voice/piper1-gpl, rhasspy/piper, SWivid/F5-TTS, idiap/coqui-ai-TTS; https://huggingface.co/api/models for hexgrad/Kokoro-82M, kyutai/pocket-tts, ResembleAI/chatterbox, chatterbox-turbo, chatterbox-nano, k2-fsa/OmniVoice, Qwen/Qwen3-TTS-12Hz-0.6B-Base, openbmb/VoxCPM2, coqui/XTTS-v2, facebook/audioseal, moonshine-ai/moonshine-base, nvidia/parakeet-tdt-0.6b-v3; npm sherpa-onnx-node, kokoro-js, @fugood/whisper.node; sherpa-onnx nodejs-addon-examples README and test_tts_non_streaming_pocket_en.js; https://k2-fsa.github.io/sherpa/onnx/tts/pocket.html; https://learn.microsoft.com/en-us/azure/ai-services/speech-service/personal-voice-create-consent; ElevenLabs PVC verification help and API pages]
---

## Claim
A twin can listen and speak on a Windows laptop CPU inside the Node process, through one Apache-2.0 native addon, with a preset voice under Apache-2.0 weights or a cloned voice under CC-BY-4.0 weights; consent for a cloned voice can follow the vendors' recorded-statement designs, and the cloned voice is one file that can be deleted.

## Method
Read on 2026-12-05. `sherpa-onnx-node` runs ONNX models in process with prebuilt Windows builds and Node examples for TTS (Kokoro, Kitten, Piper voices, Supertonic, ZipVoice, Pocket TTS) and speech to text (Whisper, Moonshine, Parakeet TDT), voice activity detection and speaker identification. Kokoro-82M has preset voices only. Kyutai's Pocket TTS clones from a wav file on the CPU; its Node example passes a reference wave, a seed (`seed: 42`) and `max_reference_audio_len: 12`, and a voice state can be exported as a safetensors file. Chatterbox (MIT code and weights) watermarks every output with Perth; AudioSeal (MIT code and weights) watermarks and detects. Azure's personal voice asks the speaker to record a fixed statement naming themselves and the company, and uses it to check the speaker matches the voice sample; ElevenLabs' professional clone asks for verification lines read aloud.

## Key numbers
- sherpa-onnx: Apache-2.0, 16,452 stars; `sherpa-onnx-node` 2.0.3, 2026-11-22, with `win-x64`, `win-ia32` and `win-arm64` builds.
- Kokoro-82M: Apache-2.0 code and weights, 13,768,540 downloads in the last 30 days (Hugging Face API), 82M parameters.
- Pocket TTS: code MIT, weights CC-BY-4.0, gated with automatic approval; about 100M parameters, "~6x real-time on a CPU of MacBook Air M4", "Uses only 2 CPU cores"; terms forbid cloning "without explicit and lawful consent".
- Chatterbox-Turbo: MIT, 350M parameters; Chatterbox-Nano: 110M, "3x faster than realtime on 8 CPU cores" (cards).
- Non-commercial or restricted cloning weights: F5-TTS (CC-BY-NC-4.0), XTTS-v2 (Coqui Public Model License), OmniVoice (CC-BY-NC), Fish Audio S2 (research licence), Spark-TTS (CC-BY-NC-SA-4.0).
- Piper moved to `OHF-Voice/piper1-gpl` (GPL-3.0); the original repository is archived.

## What Engram borrows
Proposal TW56 in `docs/research/twin/07-integration-reopened.md`: speech in through Moonshine or Whisper, speech out through Kokoro with a spoken and written AI label; then, under an amended ADR 0063 decision 14, a cloned voice through Pocket TTS after a recorded consent statement with a one-time code, checked by local speech to text and a speaker comparison, logged as an event, the voice file registered for erasure and every clip watermarked.

## What Engram does differently
The products that clone voices keep the voice as an asset of the service; here the voice is a bounded component of the person scope, deleted at offboarding, and never used for an answer the label does not mark.

## Risk to our claims
A cloned voice raises the stakes of every answer the twin gives; it must never speak text that did not pass the citation check, or the voice lends authority to a model's guess.

## Open question
What real-time factor do Kokoro and Pocket TTS reach on the demonstration laptop's CPU (no Windows x86 figure was read)?

## Notes
kokoro-js depends on a phonemiser that uses eSpeak NG, whose licence (believed GPL-3.0) was not confirmed. The ElevenLabs reading window figure came only from a search snippet.
