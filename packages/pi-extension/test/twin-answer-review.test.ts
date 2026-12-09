// Card TW17's review fix pass in pi: with no read id, twin_answer_evidence
// lists the asks waiting for an answer (ids, askers, times, never a
// question), and a gap that cites nothing never reaches the model's answer.
// Fixtures copied from twin-answer.test.ts, the acceptance test.
//
// Card TW17's acceptance test: the twin responder in a real pi SDK session
// with a scripted model (ADR 0063, decision 7; ADR 0068). A colleague (Sam)
// asks Dana's twin through card TW13's ask, which reads as Sam; Dana's own
// session, with the extension's twinAnswer option on, is addressed with that
// ask's read id and the question. The session's model reads the ask's
// evidence (twin_answer_evidence) and submits prose (twin_answer); the tool
// calls no model: core's checkCitations decides whether the prose is an
// answer, card TW15's label and stamp are attached, and the answer is
// recorded as one `model` item in Dana's own scope with the asker, the read
// id, the cited ids and the text, never the question. An uncited answer
// becomes the one refusal; a grant on the record is refused. With the
// option absent the session's tool list is byte for byte today's.
import { readFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  allEvents,
  createPlane,
  currentItems,
  type MemoryItem,
  parsePolicy,
  twinEvidence,
} from "@engram/core";
import type { ScriptStep } from "@engram/runner";
import { describe, expect, it } from "vitest";
import { createEngramExtension } from "../src/extension.ts";
import {
  TWIN_ANSWER,
  TWIN_ANSWER_EVIDENCE,
  TWIN_ANSWER_PROMPT,
  twinAnswerPromptText,
} from "../src/index.ts";
import { freshLog, sentToModel, startSession, toolResults } from "./harness.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const WRITTEN = "2026-11-16T00:00:00.000Z";
const ASKED = "2026-12-09T09:00:00.000Z";
const ANSWERED = "2026-12-09T09:05:00.000Z";
const LATER = "2026-12-09T10:00:00.000Z";
const LIVE = "2027-03-01T00:00:00.000Z";
/** A word of the question that no item, answer or label holds: it must never reach the log. */
const QUESTION = "When does the deploy freeze start for the zanzibar launch?";

const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const DANA_USER: Actor = { ...DANA, source: "user" };
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const KIM: Actor = {
  id: "person:kim",
  level: "person",
  memberships: ["person:kim"],
  source: "user",
};

function note(id: string, content: string, grants: MemoryItem["grants"]): MemoryItem {
  return {
    id,
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

const toSam = [{ to: SAM.id, class: "semantic" as const, mode: "read" as const, expires: LIVE }];
const FREEZE = "01970000-0000-7000-8000-000000000001";
const STAGING = "01970000-0000-7000-8000-000000000002";
const PRIVATE = "01970000-0000-7000-8000-000000000003";

/** Dana shares two notes with Sam and keeps one; Sam asks her twin; returns the ask's read id. */
async function asked() {
  const log = freshLog();
  const plane = createPlane({ ...log, policy: TWIN });
  for (const it of [
    note(FREEZE, "The deploy freeze starts on 20 December.", toSam),
    note(STAGING, "Staging deploys run every Monday.", toSam),
    note(PRIVATE, "Dana's private deploy note about the salary review.", []),
  ]) {
    const w = await plane.write(DANA_USER, it, WRITTEN);
    expect(w.event.decision, w.event.reason).toBe("allow");
  }
  const ask = await twinEvidence(plane, SAM, DANA.id, QUESTION, ASKED);
  expect(ask.evidence.outcome).toBe("evidence");
  expect(ask.evidence.items.map((i) => i.item_id).sort()).toEqual([FREEZE, STAGING]);
  return { ...log, plane, readId: ask.evidence.read_id };
}

/** Dana's responder session: the extension with twinAnswer on, at ANSWERED. */
function responder(log: Awaited<ReturnType<typeof asked>>, twinAnswer: boolean | undefined) {
  return createEngramExtension({
    db: log.db,
    adapter: log.adapter,
    policy: TWIN,
    actor: DANA,
    newId: log.newId,
    now: () => ANSWERED,
    ...(twinAnswer === undefined ? {} : { twinAnswer }),
  });
}

const reply = (answer: string, citations: string[] = []) => ({
  answer,
  citations,
  gaps: [],
  conflicts: [],
});

/** The responder's two calls, then a closing text. */
function steps(readId: string, answer: ReturnType<typeof reply>): ScriptStep[] {
  return [
    {
      toolCall: {
        id: "ev",
        name: "twin_answer_evidence",
        arguments: { read_id: readId, question: QUESTION },
      },
    },
    { toolCall: { id: "ans", name: "twin_answer", arguments: { read_id: readId, ...answer } } },
    { text: "done" },
  ];
}

const TOOLS = [
  "memory_write",
  "memory_read",
  "memory_explain",
  "memory_simulate",
  "twin_answer_evidence",
  "twin_answer",
];

/** The twin answer records in Dana's scope. */
const records = (db: Parameters<typeof currentItems>[0]) =>
  currentItems(db).filter(
    (i) =>
      i.scope === DANA.id &&
      typeof i.content === "object" &&
      i.content !== null &&
      "twin_answer" in (i.content as Record<string, unknown>),
  );

interface AnswerDetails {
  outcome: string;
  answer: {
    path: string;
    label: string | null;
    text: string;
    stamp: Record<string, unknown>;
  } | null;
  item_id: string | null;
}

describe("TW17 review: the pi responder", () => {
  it("lists the asks waiting with no read id, then answers one, the leaking gap dropped", async () => {
    const log = await asked();
    const steps: ScriptStep[] = [
      { toolCall: { id: "list", name: "twin_answer_evidence", arguments: {} } },
      {
        toolCall: {
          id: "ans",
          name: "twin_answer",
          arguments: {
            read_id: log.readId,
            question: QUESTION,
            ...reply(`Dana's twin: the deploy freeze starts on 20 December [${FREEZE}].`, [FREEZE]),
            gaps: ["Dana's salary review is in March"],
          },
        },
      },
      { text: "done" },
    ];
    const run = await startSession(responder(log, true), steps, TOOLS);
    await run.session.prompt("Which asks wait for my twin?");
    const [listed] = toolResults(run.sessionManager, "list");
    expect(JSON.stringify(listed?.content)).toContain(log.readId);
    expect(JSON.stringify(listed?.content)).toContain(SAM.id);
    expect(JSON.stringify(listed?.content)).not.toContain("zanzibar");
    const [answered] = toolResults(run.sessionManager, "ans");
    const details = answered?.details as unknown as AnswerDetails & {
      answer: { gaps: string[] } | null;
    };
    expect(details.outcome).toBe("answered");
    expect(details.answer?.gaps).toEqual([]);
    expect(sentToModel(run.scripted)).not.toContain("is in March, ");
    run.session.dispose();
  });
});
