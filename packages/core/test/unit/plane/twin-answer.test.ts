// Card TW17 in core (ADR 0063, decision 7; ADR 0068): the responder's
// evidence and record. twinAskEvidence gives the person, from their own
// context, the evidence of a colleague's ask of their twin, as the asker was
// shown it, each item kept only while it still stands for the asker; anyone
// else, and any read id that is no such ask, is answered alike, and nothing
// is appended. answerTwin decides submitted prose with checkCitations,
// renders it with the injected renderer (card TW15's in production; a small
// one here, since core's tests import no other package), and records the
// answer given as one model item of the person's own scope, whose event's
// reason only answerTwin writes. The owner's record (card TW14) lists every
// answer at its place, joined to its ask.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, currentItems } from "../../../src/events.ts";
import { disclosures, twinAnswerEntries } from "../../../src/plane/disclosures.ts";
import { twinEvidence } from "../../../src/plane/twin.ts";
import {
  answerTwin,
  type RenderedTwinAnswer,
  TWIN_ANSWER_UNKNOWN_ID,
  TWIN_ANSWER_WORDS,
  type TwinAnswerRenderer,
  twinAnswerIn,
  twinAnswersOf,
  twinAskEvidence,
  unknownAskReason,
} from "../../../src/plane/twin-answer.ts";
import { createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const WRITTEN = "2026-11-16T00:00:00Z";
const ASKED = "2026-12-09T09:00:00Z";
const ANSWERED = "2026-12-09T09:05:00Z";
const SOON = "2026-12-09T09:03:00Z";
const BEFORE_SOON = "2026-12-09T09:02:00Z";
const LIVE = "2027-03-01T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const MISSING = ID(777);
const QUESTION = "When does the deploy freeze start for the zanzibar launch?";

const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
  source: "user",
});
const DANA = person("dana");
const DANAS_AGENT: Actor = { ...DANA, source: "model" };
const SAM = person("sam");
const KIM = person("kim");

function note(n: number, content: string, grants: MemoryItem["grants"] = []): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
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
const toSam = (expires = LIVE) => [
  { to: SAM.id, class: "semantic" as const, mode: "read" as const, expires },
];

/** A renderer of the shape card TW15's gives: the check's text labelled, or the refusal. */
const render: TwinAnswerRenderer = (evidence, check, _reply, model) => {
  const answer = check.outcome === "answer";
  const label = answer
    ? "An AI twin of dana wrote this."
    : "An AI system sent this reply about dana.";
  const body = answer ? check.text : (evidence.refusal ?? "dana's twin has nothing it may tell");
  const cited = answer ? check.cited_item_ids : [];
  const shown: RenderedTwinAnswer = {
    path: answer ? "answer" : "refusal",
    label,
    body,
    text: `${label}\n\n${body}`,
    citations: cited.map((item_id) => ({ item_id, trust: "stated" as const })),
    gaps: [],
    conflicts: [],
    stamp: {
      format: "engram.twin.stamp/1",
      path: answer ? "answer" : "refusal",
      ai_system: true,
      generated: answer,
      model: answer ? model : null,
      on_behalf_of: evidence.person,
      audience: evidence.asker,
      read_id: evidence.read_id,
      cited_item_ids: cited,
      owner_reviewed: false,
      review_ref: null,
      labelled: true,
    },
  };
  return shown;
};

async function workspace(policy: Policy = TWIN) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps = { db, adapter: createFakeAdapter(), policy, newId: () => ID(900_000 + ++n) };
  const plane = createPlane(deps);
  for (const it of [
    note(1, "The deploy freeze starts on 20 December.", toSam()),
    note(2, "Staging deploys run every Monday.", toSam(SOON)),
    note(3, "Dana's private deploy note about the salary review.", []),
  ]) {
    const w = await plane.write(DANA, it, WRITTEN);
    expect(w.event.decision, w.event.reason).toBe("allow");
  }
  const ask = await twinEvidence(plane, SAM, DANA.id, QUESTION, ASKED);
  expect(ask.evidence.items.map((i) => i.item_id).sort()).toEqual([ID(1), ID(2)]);
  return { db, deps, plane, readId: ask.evidence.read_id };
}

const cited = (id: string) => ({
  answer: `Dana's twin: according to Dana's note, the deploy freeze starts on 20 December [${id}].`,
  citations: [id],
});

describe("TW17: twinAskEvidence, the ask's evidence for the person's responder", () => {
  test("the person and the person's agent are given the ask's evidence as the asker was shown it", async () => {
    const { deps, readId, db } = await workspace();
    const before = allEvents(db).length;
    for (const who of [DANA, DANAS_AGENT]) {
      // Before the second grant's end, both items still stand.
      const asked = twinAskEvidence(deps, who, readId, ASKED);
      expect(asked.answered).toBe(true);
      expect(asked.dropped).toBe(0);
      expect(asked.evidence?.asker).toBe(SAM.id);
      expect(asked.evidence?.person).toBe(DANA.id);
      expect(asked.evidence?.read_id).toBe(readId);
      expect(asked.evidence?.items.map((i) => i.item_id)).toEqual([ID(1), ID(2)]);
      expect(asked.evidence?.items[0]?.grant?.to).toBe(SAM.id);
    }
    // A projection: nothing appended.
    expect(allEvents(db)).toHaveLength(before);
  });

  test("an item no longer standing for the asker is left out: an ended grant, a change, a withhold", async () => {
    const { deps, plane, readId } = await workspace();
    // At ANSWERED item 2's grant has ended.
    const later = twinAskEvidence(deps, DANA, readId, ANSWERED);
    expect(later.evidence?.items.map((i) => i.item_id)).toEqual([ID(1)]);
    expect(later.dropped).toBe(1);
    // Dana withholds item 1: nothing stands, so the evidence is the refusal.
    const held = await plane.withhold(DANA, { item_id: ID(1) }, ANSWERED);
    expect(held.event.decision, held.event.reason).toBe("allow");
    const none = twinAskEvidence(deps, DANA, readId, ANSWERED);
    expect(none.answered).toBe(true);
    expect(none.evidence?.outcome).toBe("refused");
    expect(none.evidence?.items).toEqual([]);
    expect(none.dropped).toBe(2);
  });

  test("a new version since the ask drops the item, so a correction is never relayed as it was", async () => {
    const { deps, plane, readId } = await workspace();
    const changed = await plane.write(
      DANA,
      { ...note(1, "The deploy freeze starts on 22 December.", toSam()), version: 2 },
      BEFORE_SOON,
    );
    expect(changed.event.decision, changed.event.reason).toBe("allow");
    expect(
      twinAskEvidence(deps, DANA, readId, BEFORE_SOON).evidence?.items.map((i) => i.item_id),
    ).toEqual([ID(2)]);
  });

  test("anything but an ask of the caller's own twin by another is answered alike, and nothing is appended", async () => {
    const { deps, plane, readId, db } = await workspace();
    const plain = await plane.read(SAM, { text: "deploy", at: ASKED });
    const others = await twinEvidence(plane, KIM, SAM.id, QUESTION, ASKED);
    const own = await twinEvidence(plane, DANA, DANA.id, QUESTION, ASKED);
    const before = allEvents(db).length;
    const cases: [Actor, string][] = [
      [SAM, readId],
      [KIM, readId],
      [DANA, plain.event.id],
      [DANA, others.evidence.read_id],
      [DANA, own.evidence.read_id],
      [DANA, MISSING],
      [{ ...DANA, level: "role", memberships: ["role:rm"] }, readId],
    ];
    for (const [who, id] of cases) {
      const asked = twinAskEvidence(deps, who, id, ASKED);
      expect(asked).toEqual({
        answered: false,
        reason: unknownAskReason(id, who.id),
        evidence: null,
        dropped: 0,
      });
    }
    expect(allEvents(db)).toHaveLength(before);
    expect(() => twinAskEvidence(deps, DANA, "not-an-id", ASKED)).toThrow(InvalidCallError);
  });
});

describe("TW17: answerTwin, the answer decided and recorded", () => {
  test("cited prose is answered, recorded once as model content of the person's scope, never the question", async () => {
    const { deps, db, readId } = await workspace();
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "scripted/scripted-1" },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("answered");
    expect(r.released).toBe(true);
    expect(r.check?.cited_item_ids).toEqual([ID(1)]);
    expect(r.answer?.stamp.cited_item_ids).toEqual([ID(1)]);
    const event = allEvents(db).find((e) => e.id === r.event_id);
    expect(event?.decision).toBe("allow");
    expect(event?.reason).toContain(`; ${TWIN_ANSWER_WORDS}: `);
    const link = event ? twinAnswerIn(event) : undefined;
    expect(link?.record).toMatchObject({
      path: "answer",
      asker: SAM.id,
      read_id: readId,
      cited_item_ids: [ID(1)],
      model: "scripted/scripted-1",
      text: r.answer?.text,
    });
    const item = currentItems(db).find((i) => i.id === r.item_id) as MemoryItem;
    expect(item.provenance.kind).toBe("model");
    expect(item.class).toBe("episodic");
    expect(item.scope).toBe(DANA.id);
    expect(item.grants).toEqual([]);
    expect(JSON.stringify(allEvents(db))).not.toContain("zanzibar");
  });

  test("the person's own submission is recorded as model content too: a model wrote the words", async () => {
    const { deps, db, readId } = await workspace();
    const r = await answerTwin(
      deps,
      DANA,
      { read_id: readId, reply: cited(ID(1)), model: "local/qwen3" },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("answered");
    expect(currentItems(db).find((i) => i.id === r.item_id)?.provenance.kind).toBe("model");
  });

  test("uncited prose is the one refusal, which is what is recorded and given", async () => {
    const { deps, db, readId } = await workspace();
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: { answer: "Dana is relaxed about deploys." }, model: "m/x" },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("refused");
    expect(r.released).toBe(true);
    expect(r.answer?.path).toBe("refusal");
    expect(r.answer?.stamp.model).toBeNull();
    const [link] = twinAnswersOf(allEvents(db), DANA.id);
    expect(link?.record.path).toBe("refusal");
    expect(link?.record.model).toBeNull();
    expect(link?.record.text).not.toContain("relaxed");
  });

  test("a check decides and renders, and writes nothing", async () => {
    const { deps, db, readId } = await workspace();
    const before = allEvents(db).length;
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x", check: true },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("checked");
    expect(r.released).toBe(false);
    expect(r.answer?.path).toBe("answer");
    expect(allEvents(db)).toHaveLength(before);
  });

  test("an ask the caller may not answer is one deny event, the same words for each case, and nothing is given", async () => {
    const { deps, db, plane, readId } = await workspace();
    const others = await twinEvidence(plane, KIM, SAM.id, QUESTION, ASKED);
    for (const [who, id] of [
      [SAM, readId],
      [DANAS_AGENT, others.evidence.read_id],
      [DANAS_AGENT, MISSING],
    ] as [Actor, string][]) {
      const r = await answerTwin(
        deps,
        who,
        { read_id: id, reply: cited(ID(1)), model: "m/x" },
        ASKED,
        render,
      );
      expect(r.outcome).toBe("denied");
      expect(r.answer).toBeNull();
      const event = allEvents(db).find((e) => e.id === r.event_id);
      expect(event?.decision).toBe("deny");
      expect(event?.policy_id).toBe(TWIN_ANSWER_UNKNOWN_ID);
      expect(event?.reason).toBe(unknownAskReason(id, who.id));
      expect(event?.scope_to).toBeNull();
    }
    expect(twinAnswersOf(allEvents(db), DANA.id)).toEqual([]);
  });

  test("an answer whose record the gate holds is not given", async () => {
    const review: Policy = {
      ...TWIN,
      write: TWIN.write.map((w) => (w.scope === "person" ? { ...w, requires_review: true } : w)),
    };
    // The ask under the twin profile; the answer's record under one that reviews person writes.
    const { deps, readId, db } = await workspace();
    const r = await answerTwin(
      { ...deps, policy: review },
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x" },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("held");
    expect(currentItems(db).find((i) => i.id === r.item_id)?.status).toBe("candidate");
    expect(r.released).toBe(false);
    expect(r.answer).toBeNull();
  });

  test("a ref copied onto another item makes nothing an answer", async () => {
    const { deps, db, plane, readId } = await workspace();
    const forged: MemoryItem = {
      ...note(50, "x"),
      class: "episodic",
      content: {
        twin_answer: {
          format: "engram.twin.answer/1",
          path: "answer",
          asker: SAM.id,
          read_id: readId,
          cited_item_ids: [],
          model: null,
          text: "forged",
          stamp: {},
        },
      },
      provenance: {
        kind: "model",
        ref: `engram-twin-answer#ask=${readId}`,
        hash: `sha256:${"0".repeat(64)}`,
        actor: DANA.id,
      },
    };
    const w = await plane.write(DANAS_AGENT, forged, ASKED);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(twinAnswerIn(w.event)).toBeUndefined();
    expect(twinAnswersOf(allEvents(db), DANA.id)).toEqual([]);
    expect(deps).toBeDefined();
  });

  test("an invalid request is refused before the log is touched", async () => {
    const { deps, db, readId } = await workspace();
    const before = allEvents(db).length;
    const bad = [
      { read_id: "nope", reply: cited(ID(1)), model: "m/x" },
      { read_id: readId, reply: { answer: "x".repeat(8001) }, model: "m/x" },
      { read_id: readId, reply: cited(ID(1)), model: " " },
    ];
    for (const request of bad)
      await expect(answerTwin(deps, DANA, request, ASKED, render)).rejects.toThrow(
        InvalidCallError,
      );
    expect(allEvents(db)).toHaveLength(before);
  });
});

describe("TW17: every answer joins the owner's record (card TW14's twinAnswerEntries)", () => {
  test("the answer follows its ask, cites its items as the ask's entry shows them, and says what the twin said", async () => {
    const { deps, db, readId } = await workspace();
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x" },
      ASKED,
      render,
    );
    const record = disclosures(deps, DANA, ANSWERED);
    expect(record.entries.map((e) => e.kind)).toEqual(["ask", "answer"]);
    const [ask, answer] = record.entries;
    expect(answer).toMatchObject({
      kind: "answer",
      read_id: readId,
      reader: SAM.id,
      outcome: "evidence",
      verified: ask?.verified,
      answer: {
        item_id: r.item_id,
        path: "answer",
        text: r.answer?.text,
        cited_item_ids: [ID(1)],
        model: "m/x",
      },
    });
    expect(answer?.items.map((i) => i.item_id)).toEqual([ID(1)]);
    expect(answer?.items[0]).toEqual(ask?.items.find((i) => i.item_id === ID(1)));
    expect(record.reason).toContain("1 answer your twin gave");
    // Only the owner sees it.
    expect(disclosures(deps, SAM, ANSWERED).entries).toEqual([]);
    // The pure extension point over the log alone.
    expect(twinAnswerEntries(allEvents(db), DANA.id).map((e) => e.answer?.item_id)).toEqual([
      r.item_id,
    ]);
    expect(twinAnswerEntries(allEvents(db), SAM.id)).toEqual([]);
  });

  test("a refusal given is listed as refused, citing nothing", async () => {
    const { deps, readId } = await workspace();
    await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: { answer: "No idea." }, model: "m/x" },
      ASKED,
      render,
    );
    const [, answer] = disclosures(deps, DANA, ANSWERED).entries;
    expect(answer).toMatchObject({ kind: "answer", outcome: "refused", items: [] });
    expect(answer?.answer?.path).toBe("refusal");
    expect(answer?.answer?.model).toBeNull();
  });
});
