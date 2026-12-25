# @engram/tag

The memory tag and the `memory_write` and `memory_read` definitions every surface shows a model, as pure functions with no pi import (card E8.14's review fix pass, finding E8.14-4; ADR [0033](../../docs/decisions/0033-shared-model-package.md)). The pi extension, the MCP server, the framework kit and `@engram/ai-sdk` all render governed memory through it. Beside the tag, and never inside it, it holds the twin answer contract (card TW15; ADR [0063](../../docs/decisions/0063-the-employee-twin.md), decisions 7 to 9): what a model composing a twin's answer, or a reader of one, is shown. Back to the [root README](../../README.md).

## Rules

- **One shape everywhere.** A governed read is shown as `<engram:memory read_id policy_id filtered>` with one `<engram:item>` per item, content escaped (ADR [0015](../../docs/decisions/0015-evaluation-protocol.md), amended in PR 6); an ungoverned read (conditions C2 to C4) uses the same shape without the read id and rules.
- **Openers are defused.** `neutraliseTags` turns `<` and its lookalikes before `engram` into `&lt;`, so no other text can pass as governed memory; it is the pi path's, unchanged from before card E8.14, so no registered condition's prompt moves. `neutraliseEntities` and `neutraliseAcross`, for the framework adapters only, also defuse an opener written as a numeric character reference (`&#60;`, `&#x3c;`) or split across adjacent texts (review findings E8.14-7 and E8.14-13).
- **The tag stays as registered.** `src/tag.ts` and `src/tools.ts` are condition C5's and C7's, pinned by cassettes; the twin's definition is a separate module, and `test/twin-answer.test.ts` holds both files to their bytes before card TW15.
- **Every twin answer is labelled and stamped.** Four paths (`evidence`, card TW13's packet as it stands; `answer`, prose a model composed from it; `refusal`; `draft`, written on the person's behalf) each open with a plain label naming the person and saying the person has not reviewed it, and carry a stamp: the read id, the cited item ids, the model and whether a model generated the text. Only the owner may hide the label, and only on an answer to the owner alone (OpenExecutive's disclosure rule, ported stricter). Only inline citations count, and an answer needs a sentence outside an `[inference]` mark that cites the evidence; anything else is the one refusal, the same words and stamp whatever the reason, taken from the packet and naming the person by id. Model text is NFKC-normalised and stripped of format characters first, so no zero-width, fullwidth or bidi disguise fakes a citation; the prose is plain text, so a surface rendering HTML escapes it. Evidence content is escaped as the tag escapes it and every opener defused, lookalikes included.
- **No pi, no policy.** Its only workspace dependency is `@engram/core`, for types; `typebox` defines the tool parameters. Biome's restricted imports refuse pi packages here.

## Main modules

| module | what it holds |
|---|---|
| `src/tag.ts` | `recallDetails`, `tagRecall`, `tagUngovernedRead`, `neutraliseTags`, `neutraliseEntities`, `neutraliseAcross`, `WITHHELD`, and the `RecallDetails` and `RecalledItem` types |
| `src/cut.ts` | `cutShortText`: a guard cut short at the fetch or the rank, in the words `memory_guard`, `@engram/ai-sdk`'s recall tool and pi's notice give (card GV35) |
| `src/tools.ts` | `MEMORY_WRITE`, `MEMORY_READ` and `writeResultText` |
| `src/twin.ts` | the twin answer contract: `twinEvidenceBlock`, `TWIN_ANSWER_CONTRACT` (GBrain's, ported: a citation per claim by item id, `[inference]` on anything uncited, gaps, conflicts, trust labels), `twinAnswerPrompt`, `parseTwinReply`, `TWIN_REPLY_PARAMETERS`, `trustOf`, `twinLabel`, `twinStamp`, and the four builders `twinEvidenceAnswer`, `twinProseAnswer`, `twinRefusalAnswer`, `twinDraftAnswer` |

The pi extension's `context` handler, which rebuilds recorded results and withholds every other memory result, stays in `packages/pi-extension/src/tag.ts`, which re-exports these names.

## Test

```sh
make test-one T=packages/tag/test/tag.test.ts
make test-one T=packages/tag/test/twin-answer.test.ts
```

## What is next

Card TW17's responder composes prose under the contract and renders it with `twinProseAnswer`; a route or card TW43's screen returns the evidence path's label and stamp (`docs/log/2026-12-08-tw15-finding-route-carries-no-label.md`).
