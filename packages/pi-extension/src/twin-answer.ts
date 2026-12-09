// Card TW17: the twin responder's prompt and rendering, for the extension's
// twinAnswer option (ADR 0063, decision 7). The prompt is the one template
// every responder is addressed with: pi loads its copy in the pi package as
// `/twin-answer <read-id> <question>` (packages/pi-package/prompts/
// twin-answer.md, held byte for byte to this file by the package's test), the
// MCP server serves it as the prompt `engram_twin_answer`, and a runner
// script (card TW32's driver) fills it with twinAnswerPromptText, needing
// nothing of the pi package's environment switch.
//
// The rendering is card TW15's (packages/tag/src/twin.ts), handed to core's
// answerTwin as its renderer: core's citation check decides, and tag words
// the label and the stamp. POST /twin/answer injects the same two calls
// (packages/server/src/routes.ts, renderTwinAnswer), so the pi path and the
// served path render alike.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { TwinAnswerRenderer } from "@engram/core";
import { twinProseAnswer, twinRefusalAnswer } from "@engram/tag";

/** The responder's prompt template, a pi prompt file: `$1` the ask's read id, `${@:2}` the question. */
export const TWIN_ANSWER_PROMPT = fileURLToPath(
  new URL("../prompts/twin-answer.md", import.meta.url),
);

/** pi's "the arguments from the second on", written apart so it reads as no JavaScript template. */
const REST = ["$", "{@:2}"].join("");

/** The template's body, its front matter removed. */
export function twinAnswerTemplate(): string {
  const text = readFileSync(TWIN_ANSWER_PROMPT, "utf8").replaceAll("\r\n", "\n");
  const end = text.startsWith("---\n") ? text.indexOf("\n---\n", 4) : -1;
  return end < 0 ? text : text.slice(end + "\n---\n".length);
}

/**
 * The prompt a responder is addressed with, as pi expands `/twin-answer
 * <read-id> <question>`: the read id for `$1` and the question for `${@:2}`.
 * The question is the colleague's and is never recorded by Engram.
 */
export function twinAnswerPromptText(readId: string, question: string): string {
  return twinAnswerTemplate()
    .replaceAll(REST, "\u0000")
    .replaceAll("$1", readId)
    .replaceAll("\u0000", question);
}

/**
 * Card TW15's rendering of a checked answer: the cited prose, labelled and
 * stamped, over the check's text (each citation an exact evidence id), when
 * the check says it is an answer; else the one refusal. A release of a
 * held answer (card TW18) names the person's review, and the label says so,
 * as POST /twin/held/release renders it.
 */
export const renderTwinAnswer: TwinAnswerRenderer = (evidence, check, reply, model, review) =>
  check.outcome === "answer"
    ? twinProseAnswer(
        evidence,
        {
          answer: check.text,
          citations: reply.citations ?? [],
          // Only the gaps and conflicts the check passed (card TW17's review, finding 1).
          gaps: check.gaps,
          conflicts: check.conflicts,
        },
        review === undefined
          ? { model }
          : {
              model,
              reviewed: { ref: review.ref, ...(review.by === undefined ? {} : { by: review.by }) },
            },
      )
    : twinRefusalAnswer(evidence);
