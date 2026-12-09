# TW56b The cloned voice: the person's own, under a recorded consent

Status: not started. Paths: packages/voice/, packages/core/src/twin/speech.ts, packages/core/test/unit/twin/speech.test.ts, packages/runner/src/twin-voice/, packages/runner/scripts/twin-voice.ts, research/configs/speech-models.json, NOTICE, docs/absorbed.md, docs/decisions/, docs/log/.

Amended 2026-12-09 by card TW62 (ADR 0071): the consent to a cloned voice is no longer refused to an agent under delegated authority. On the lead's words of 2026-12-09, the person's agent may submit the person's recorded statement and record the consent through the MCP tool with card TW62's safeguards (a plan from POST /acts/plan and a confirm token bound to it, core refusing a delegated act with no plan or a stale one under `engram/delegated/plan` and `engram/delegated/stale`; the event attested `delegated` and its reason ending with the clause that names it as the agent's act for its person with the plan; a notice to the person until marked seen; the person asked through the client's form elicitation where the client supports it); the one-time code, the recognition and the speaker check against the person's own voice are unchanged, so an agent can record only a consent the person spoke. A model-sourced actor stays refused. Step 1, step 3 and "How it stays governed" are amended to say so; the rest of the card stands.

From `docs/tasks/twin-plan.md`, pull request 53 of 60 (ADR 0063, decisions 9 and 14; ADR 0065, decisions 4, 5 and 8; `docs/research/twin/07-integration-reopened.md`, "Showpieces", rank 9, and proposal TW56, its second part). Lane: product. Wave: 6. Effort: M. Off by default; third in the cut order. Read AGENTS.md, the plan's entry for this card, ADR 0063, ADR 0065 and card TW56 with its ADR before starting, then card TW45.

Goal: a cloned voice of the consenting person only, with Kyutai's Pocket TTS, behind a flag of card TW56's voice page and off by default. Before any cloning the person records a fixed statement naming themselves, the one use (the twin's answers to colleagues the person's grants admit) and a one-time code; local speech to text checks the statement and the code, a speaker comparison checks the voice against the reference audio, and the consent is recorded as card TW45's consent event with a register row of kind `voice`. The voice state is one owner-only file, a bounded component: revoking the consent deletes it at once, and offboarding deletes it whole. Every clip is watermarked and starts with the spoken AI label.

Why: Pocket TTS is MIT code with CC-BY-4.0 weights, about 100M parameters, "~6x real-time on a CPU of MacBook Air M4" and "Uses only 2 CPU cores", and its terms forbid cloning "without explicit and lawful consent"; Azure's personal voice asks the speaker to record a fixed statement naming themselves and the company and checks the speaker against the voice sample; ElevenLabs asks for verification lines read aloud (`repo-local-speech-stack.md`). It is "the strongest misuse risk of the list" (`07-integration-reopened.md`, Showpieces, rank 9), so ADR 0065's decision 4 keeps what ADR 0063's decision 14 asked of any likeness: one named use, revocation at once, never assigned to an employer, destroyed at departure.

Steps:

1. Tests first. `packages/core/test/unit/twin/speech.test.ts` (extended): a cloned voice with no live consent event, or after revocation, is refused; a voice belonging to anyone but the answering twin's owner is refused; a consent given by a model-sourced actor is refused; one given by the person's agent under delegated authority is recorded only on a plan (with none or a stale one refused, `engram/delegated/plan`, `engram/delegated/stale`), attested `delegated`, with card TW62's clause and a notice until seen, and its statement must still pass the code and the speaker check (until 2026-12-09 the fifth act an agent could not finish alone, ADR 0065, decision 8). `packages/voice/test/clone.test.ts` with a fake synthesiser and a fake recogniser: the consent flow refuses a statement whose code does not match; revocation deletes the voice file at once; offboarding deletes it and the deletion report lists it with TW45's wording; every clip carries the watermark mark and starts with the label. See each fail first.
2. An amendment to card TW56's ADR: the consent statement's wording and the one use it names; what the speaker comparison proves and does not; the watermark; that a cloned voice is only the owner's own.
3. The consent flow on TW56's page, behind its flag: the statement, the one-time code, recognition, the speaker comparison through `sherpa-onnx-node`'s speaker identification (if it does not work from Node, the card stops and says so), TW45's consent event and register row. The MCP tool submits the person's recorded statement and records the consent for them under delegated authority, with card TW62's safeguards (a plan from POST /acts/plan and a confirm token bound to it, core refusing a delegated act with no plan or a stale one under `engram/delegated/plan` and `engram/delegated/stale`; the event attested `delegated` and its reason ending with the clause that names it as the agent's act for its person with the plan; a notice to the person until marked seen; the person asked through the client's form elicitation where the client supports it); the statement, the code and the speaker check are the same as on the page.
4. Pocket TTS for the cloned voice; the voice state as one owner-only file under `.engram/voice/<owner>/`; the deleter TW45 calls.
5. The watermark: AudioSeal run in its own environment under `.engram/` (ADR 0065, decision 7), or Chatterbox's Perth watermark if the card chooses Chatterbox; the choice in the log.
6. `NOTICE` (the CC-BY-4.0 attribution to Kyutai for Pocket TTS's weights), the register rows, log entries.

Absorbs (added 2026-12-05, ADR 0064; reread the licence at the revision taken from):

- kyutai/pocket-tts (code MIT, weights CC-BY-4.0, gated with automatic approval): data, fetched by sha256; the CC-BY-4.0 attribution in `NOTICE`; its terms on consent kept.
- facebookresearch/audioseal (MIT code and weights): run as a sidecar in its own environment; or resemble-ai/chatterbox with Perth (MIT).

Files: packages/voice/src/clone.ts (new), packages/voice/test/clone.test.ts (new), packages/core/src/twin/speech.ts, packages/core/test/unit/twin/speech.test.ts, packages/runner/src/twin-voice/, packages/runner/scripts/twin-voice.ts, research/configs/speech-models.json, NOTICE, docs/absorbed.md, docs/decisions/ (the amendment), docs/log/.

Depends on: TW56 (the voice page, the runtime and its ADR), TW45 (the consent event, the register and the deleter).

Decision: the amendment to TW56's ADR in step 2.

Acceptance: `make test-one T=packages/voice/test/clone.test.ts` (no voice without a consent event; revocation deletes the file at once; offboarding deletes it; every clip watermarked and labelled) and `make test-one T=packages/core/test/unit/twin/speech.test.ts`.

How it is shown offline, and what it needs: on `make twin-voice` with the flag on, the network off, Pocket TTS's weights downloaded once (their size recorded in `research/configs/speech-models.json`), the consenting person present to record the statement, a microphone and speakers; the watermark sidecar's environment installed once.

How it stays governed: off by default; the person's own recorded, revocable consent first, which an agent may record for them only on a plan, from the person's own spoken statement, attested and shown to them as a notice until seen; the voice is the person's own and nobody else's; deleted at once on revocation and whole at offboarding; every clip labelled and watermarked; nothing spoken that did not pass TW17's check.

Risks: the strongest misuse risk of the plan; laws on digital replicas are mechanisms here, never a claim of lawfulness (`04-products-and-governance.md`, point 5e). Whether sherpa-onnx's speaker identification works from Node was not checked. A speaker comparison is evidence, not proof, of who spoke.

Guard: plan section 4, rules 1 to 3, for this card. `Plane.read`, `Plane.write` and the tag are not changed; no policy option, no `schema_version` bump, `twin.yaml` not changed. Pilot-run code this card edits, for its `change` entry (rule 1): `packages/core/src/twin/speech.ts`, under an export TW56 already added; no pilot config calls it.

Out of scope: a voice of anyone but the consenting owner; a face, an avatar or video; a voice assigned to or made for an employer.
