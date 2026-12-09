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
  heldAnswers,
  type MemoryItem,
  markReviewFirst,
  type Policy,
  parsePolicy,
  releaseHeldAnswer,
  twinDeliveries,
  twinEvidence,
} from "@engram/core";
import type { ScriptStep } from "@engram/runner";
import { describe, expect, it } from "vitest";
import { createEngramExtension } from "../src/extension.ts";
import {
  renderTwinAnswer,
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
function responder(
  log: Awaited<ReturnType<typeof asked>>,
  twinAnswer: boolean | undefined,
  policy: Policy = TWIN,
) {
  return createEngramExtension({
    db: log.db,
    adapter: log.adapter,
    policy,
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

describe("TW17: the twin responder in a pi session", () => {
  it("exports the prompt, which pi loads as /twin-answer, filled with the ask and the question", () => {
    const text = readFileSync(TWIN_ANSWER_PROMPT, "utf8");
    expect(text).toMatch(/^---\ndescription: /);
    const filled = twinAnswerPromptText("READ-ID", QUESTION);
    expect(filled).toContain("READ-ID");
    expect(filled).toContain(QUESTION);
    expect(filled).toMatch(/third person/);
    expect(filled).toMatch(/predict/);
    expect(filled).toContain("twin_answer_evidence");
    expect(TWIN_ANSWER.name).toBe("twin_answer");
    expect(TWIN_ANSWER_EVIDENCE.name).toBe("twin_answer_evidence");
  });

  it("a cited answer carries the label and the stamp, and is recorded as one model item, never the question", async () => {
    const log = await asked();
    const prose = reply(
      `Dana's twin: according to Dana's note, the deploy freeze starts on 20 December [${FREEZE}].`,
      [FREEZE],
    );
    const run = await startSession(responder(log, true), steps(log.readId, prose), TOOLS);
    await run.session.prompt(twinAnswerPromptText(log.readId, QUESTION));
    expect(run.scripted.remaining()).toBe(0);

    // The evidence reached the model, the contract with it; the session keeps a placeholder.
    const sent = sentToModel(run.scripted);
    expect(sent).toContain("The deploy freeze starts on 20 December.");
    expect(sent).toContain("Cite every claim");
    expect(sent).not.toContain("salary review");
    const [evidence] = toolResults(run.sessionManager, "ev");
    expect(JSON.stringify(evidence?.content)).not.toContain("20 December");

    const [answered] = toolResults(run.sessionManager, "ans");
    const details = answered?.details as unknown as AnswerDetails;
    expect(details.outcome).toBe("answered");
    expect(details.answer?.path).toBe("answer");
    expect(details.answer?.label).toBe(
      "An AI twin of dana wrote this from what dana shared with you. dana has not reviewed it.",
    );
    expect(details.answer?.text.startsWith(details.answer?.label as string)).toBe(true);
    expect(details.answer?.stamp).toMatchObject({
      format: "engram.twin.stamp/1",
      path: "answer",
      ai_system: true,
      generated: true,
      model: "scripted/scripted-1",
      on_behalf_of: DANA.id,
      audience: SAM.id,
      read_id: log.readId,
      cited_item_ids: [FREEZE],
      owner_reviewed: false,
      labelled: true,
    });

    // One model item in Dana's own scope: asker, read id, cited ids and the answer's text.
    const recorded = records(log.db);
    expect(recorded).toHaveLength(1);
    const record = recorded[0] as MemoryItem;
    expect(record.id).toBe(details.item_id);
    expect(record.provenance.kind).toBe("model");
    expect(record.owner).toBe(DANA.id);
    expect((record.content as { twin_answer: Record<string, unknown> }).twin_answer).toMatchObject({
      path: "answer",
      asker: SAM.id,
      read_id: log.readId,
      cited_item_ids: [FREEZE],
      text: details.answer?.text,
    });
    // The question is never recorded: not in an event, not in an item.
    expect(JSON.stringify(allEvents(log.db))).not.toContain("zanzibar");
    expect(JSON.stringify(currentItems(log.db))).not.toContain("zanzibar");
    run.session.dispose();

    // A grant on the record is refused (ADR 0004 decision D4: model content carries no grants)...
    const plane = createPlane({ ...log, policy: TWIN });
    const granted = await plane.changeGrants(
      DANA_USER,
      record.id,
      { add: [{ to: SAM.id, class: "episodic", mode: "read", expires: LIVE }] },
      LATER,
    );
    expect(granted.event.decision).toBe("deny");
    expect(granted.event.policy_id).toBe("engram/write/grant");
    // ...and so is the person's own rewrite carrying one: the record held model content.
    const rewrite = await plane.write(
      DANA_USER,
      {
        ...record,
        version: record.version + 1,
        grants: [{ to: SAM.id, class: "episodic", mode: "read", expires: LIVE }],
      },
      LATER,
    );
    expect(rewrite.event.decision).toBe("deny");
    expect(["engram/grant/held-untrusted", "engram/write/grant"]).toContain(
      rewrite.event.policy_id,
    );
  });

  it("an uncited answer becomes the one refusal, labelled, and the refusal is what is recorded", async () => {
    const log = await asked();
    const prose = reply("Dana's twin: Dana is relaxed about deploys before the holidays.");
    const run = await startSession(responder(log, true), steps(log.readId, prose), TOOLS);
    await run.session.prompt(twinAnswerPromptText(log.readId, QUESTION));
    const [answered] = toolResults(run.sessionManager, "ans");
    const details = answered?.details as unknown as AnswerDetails;
    expect(details.outcome).toBe("refused");
    expect(details.answer?.path).toBe("refusal");
    expect(details.answer?.label).toBe(
      "An AI system sent this reply about dana. dana has not reviewed it.",
    );
    expect(details.answer?.text).toContain(
      "person:dana's twin has nothing it may tell person:sam about this.",
    );
    expect(details.answer?.text).not.toContain("relaxed");
    expect(details.answer?.stamp).toMatchObject({
      path: "refusal",
      generated: false,
      model: null,
      cited_item_ids: [],
    });
    const recorded = records(log.db);
    expect(recorded).toHaveLength(1);
    const content = recorded[0]?.content as { twin_answer: { path: string } } | undefined;
    expect(content?.twin_answer.path).toBe("refusal");
    run.session.dispose();
  });

  it("an answer citing only an item outside the ask's evidence is the refusal", async () => {
    const log = await asked();
    const prose = reply(`Dana's twin: the salary review is in March [${PRIVATE}].`, [PRIVATE]);
    const run = await startSession(responder(log, true), steps(log.readId, prose), TOOLS);
    await run.session.prompt(twinAnswerPromptText(log.readId, QUESTION));
    const [answered] = toolResults(run.sessionManager, "ans");
    const details = answered?.details as unknown as AnswerDetails;
    expect(details.answer?.path).toBe("refusal");
    expect(details.answer?.text).not.toContain(PRIVATE);
    expect(details.answer?.text).not.toContain("salary");
    run.session.dispose();
  });

  it("an ask that is not of the session's person is refused alike, and nothing is recorded", async () => {
    const log = await asked();
    // Kim asks Sam's twin: an ask, but not of Dana.
    const plane = createPlane({ ...log, policy: TWIN });
    const other = await twinEvidence(plane, KIM, SAM.id, QUESTION, ASKED);
    const prose = reply(`Dana's twin: the deploy freeze starts on 20 December [${FREEZE}].`, [
      FREEZE,
    ]);
    for (const readId of [other.evidence.read_id, "01970000-0000-7000-8000-000000000999"]) {
      const run = await startSession(responder(log, true), steps(readId, prose), TOOLS);
      await run.session.prompt(twinAnswerPromptText(readId, QUESTION));
      const [evidence] = toolResults(run.sessionManager, "ev");
      const [answered] = toolResults(run.sessionManager, "ans");
      expect(evidence?.isError).toBe(true);
      expect((answered?.details as unknown as AnswerDetails | undefined)?.outcome).toBe("denied");
      expect(JSON.stringify(answered?.content)).toContain(`no ask ${readId} of person:dana's twin`);
      run.session.dispose();
    }
    expect(records(log.db)).toEqual([]);
  });

  it("with the option absent the session's tools are byte for byte today's", async () => {
    const log = await asked();
    const toolsOf = async (twinAnswer: boolean | undefined) => {
      const run = await startSession(responder(log, twinAnswer), [{ text: "ok" }], TOOLS);
      await run.session.prompt("hello");
      // The tools the session offers its model, and its system prompt, its folder made stable.
      const shown = {
        active: run.session.getActiveToolNames(),
        tools: run.session.getAllTools(),
        systemPrompt: run.session.systemPrompt
          .replaceAll(run.cwd, "{cwd}")
          .replaceAll(run.cwd.replaceAll("\\", "/"), "{cwd}"),
      };
      run.session.dispose();
      return JSON.stringify(shown, null, 2);
    };
    const absent = await toolsOf(undefined);
    expect(await toolsOf(false)).toBe(absent);
    await expect(`${absent}\n`).toMatchFileSnapshot("./__snapshots__/twin-answer-off.tools.json");
    // The extension registers exactly the four memory tools unless asked.
    const names: string[] = [];
    const pi = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "registerTool"
            ? (tool: { name: string }) => names.push(tool.name)
            : () => undefined,
      },
    ) as unknown as ExtensionAPI;
    responder(log, undefined)(pi);
    expect(names).toEqual(["memory_write", "memory_read", "memory_explain", "memory_simulate"]);
    const on: string[] = [];
    const piOn = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "registerTool" ? (tool: { name: string }) => on.push(tool.name) : () => undefined,
      },
    ) as unknown as ExtensionAPI;
    responder(log, true)(piOn);
    expect(on).toEqual([...names, "twin_answer_evidence", "twin_answer"]);
  });
});

// Card TW18: Dana marks every answer of her twin review-first, under a policy
// that routes her scope's requests to her. The responder's answer is held for
// her review: the tool says so, gives nothing (no text, no answer), and is no
// error; her release, rendered by the same renderer, says she reviewed it.
describe("TW18: an answer held for the person's review, in a pi session", () => {
  const ROUTED: Policy = {
    ...TWIN,
    approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
  };

  it("shows a held answer as held for the person's review, with nothing given", async () => {
    const log = await asked();
    const deps = { ...log, policy: ROUTED };
    const marked = await markReviewFirst(deps, DANA_USER, { all: true }, ASKED);
    expect(marked.decision, marked.message).toBe("allow");
    const prose = reply(
      `Dana's twin: according to Dana's note, the deploy freeze starts on 20 December [${FREEZE}].`,
      [FREEZE],
    );
    const run = await startSession(responder(log, true, ROUTED), steps(log.readId, prose), TOOLS);
    await run.session.prompt(twinAnswerPromptText(log.readId, QUESTION));
    expect(run.scripted.remaining()).toBe(0);
    const [answered] = toolResults(run.sessionManager, "ans");
    const details = answered?.details as unknown as AnswerDetails & { released: boolean };
    expect(details.outcome).toBe("held");
    expect(details.released).toBe(false);
    expect(details.answer).toBeNull();
    expect(answered?.isError).toBe(false);
    const shown = JSON.stringify(answered?.content);
    expect(shown).toContain("held, not given");
    expect(shown).toContain("approval queue");
    expect(shown).toContain(`${SAM.id} is given nothing until ${DANA.id} releases`);
    // Nothing of the answer is in the tool's result.
    expect(shown).not.toContain("20 December");
    run.session.dispose();

    // It waits in Dana's queue as model content; Sam is given nothing yet.
    const held = heldAnswers(deps, DANA_USER, LATER).held;
    expect(held.map((h) => [h.item_id, h.asker, h.state, h.kind])).toEqual([
      [details.item_id, SAM.id, "pending", "model"],
    ]);
    expect(twinDeliveries(deps, SAM, LATER)).toEqual([]);

    // Her release, rendered as the served path renders it, says she reviewed it.
    const released = await releaseHeldAnswer(
      deps,
      DANA_USER,
      details.item_id as string,
      LATER,
      renderTwinAnswer,
    );
    expect(released.outcome, released.message).toBe("released");
    expect(released.delivered?.label).toContain("reviewed");
    expect(released.delivered?.label).not.toContain("has not reviewed");
    expect(released.delivered?.stamp).toMatchObject({
      owner_reviewed: true,
      review_ref: released.event.id,
    });
    const given = twinDeliveries(deps, SAM, LATER);
    expect(given.map((d) => [d.state, d.text])).toEqual([["released", released.delivered?.text]]);
  });

  // Card TW18's fix pass: an ask whose answer is held is no ask waiting for
  // an answer; with no read id the tool lists it apart, awaiting review.
  it("with no read id lists a held ask apart, awaiting the person's review, never as one to answer", async () => {
    const log = await asked();
    const deps = { ...log, policy: ROUTED };
    expect((await markReviewFirst(deps, DANA_USER, { all: true }, ASKED)).decision).toBe("allow");
    const prose = reply(`Dana's twin: the deploy freeze starts on 20 December [${FREEZE}].`, [
      FREEZE,
    ]);
    const first = await startSession(responder(log, true, ROUTED), steps(log.readId, prose), TOOLS);
    await first.session.prompt(twinAnswerPromptText(log.readId, QUESTION));
    const [held] = toolResults(first.sessionManager, "ans");
    const itemId = (held?.details as unknown as AnswerDetails | undefined)?.item_id as string;
    expect(itemId).toEqual(expect.any(String));
    first.session.dispose();

    const list: ScriptStep[] = [
      { toolCall: { id: "list", name: "twin_answer_evidence", arguments: {} } },
      { text: "done" },
    ];
    const run = await startSession(responder(log, true, ROUTED), list, TOOLS);
    await run.session.prompt("Which asks wait for my twin?");
    const [listed] = toolResults(run.sessionManager, "list");
    const details = listed?.details as unknown as {
      asks: unknown[];
      awaiting_review: { read_id: string; item_id: string }[];
    };
    expect(details.asks).toEqual([]);
    expect(details.awaiting_review).toEqual([
      expect.objectContaining({ read_id: log.readId, asker: SAM.id, item_id: itemId }),
    ]);
    const text = JSON.stringify(listed?.content);
    expect(text).toContain("0 asks of person:dana's twin with no answer yet");
    expect(text).toContain(`Awaiting ${DANA.id}'s review, 1, not to be answered again:`);
    expect(text).toContain(`its answer is held as ${itemId} v1`);
    expect(text).toContain("engram twin held");
    expect(text).not.toContain("20 December");
    expect(text).not.toContain("zanzibar");
    run.session.dispose();
  });
});
