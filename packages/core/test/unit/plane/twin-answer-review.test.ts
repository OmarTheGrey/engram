// Card TW17's review fix pass, in core: gaps and conflicts held to the
// citation rule through answerTwin (finding 1), one answer per ask unless the
// next names the one it supersedes (finding 9), and the person's unanswered
// asks listed (the review's first improvement). Its fixtures are the ones of
// packages/core/test/unit/plane/twin-answer.test.ts, copied.
//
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
  TWIN_ANSWER_ANSWERED_ID,
  TWIN_ANSWER_UNKNOWN_ID,
  TWIN_ANSWER_WORDS,
  type TwinAnswerRenderer,
  twinAnswerIn,
  twinAnswersOf,
  twinAskEvidence,
  twinUnansweredAsks,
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
    gaps: answer ? check.gaps : [],
    conflicts: answer ? check.conflicts : [],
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

/** A renderer that releases the reply's own gaps, as the review found the routes did. */
const leaky: TwinAnswerRenderer = (evidence, check, reply, model) => ({
  ...render(evidence, check, reply, model),
  gaps: [...(reply.gaps ?? [])],
});

const LEAK = "Dana's salary review is in March, per her private note";

describe("TW17 review, finding 1: gaps and conflicts through answerTwin", () => {
  test("the review's probe: a cited answer with a leaking gap is given without the gap", async () => {
    const { deps, readId, db } = await workspace();
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: { ...cited(ID(1)), gaps: [LEAK] }, model: "m/x" },
      ASKED,
      render,
    );
    expect(r.outcome).toBe("answered");
    expect(r.answer?.gaps).toEqual([]);
    expect(r.check?.dropped).toEqual({ gaps: 1, conflicts: 0 });
    // The private item itself names the salary review; the gap's words never reach the log.
    expect(JSON.stringify(allEvents(db))).not.toContain("is in March");
  });

  test("a renderer that releases a gap the check dropped is refused before anything is written", async () => {
    const { deps, readId, db } = await workspace();
    const before = allEvents(db).length;
    await expect(
      answerTwin(
        deps,
        DANAS_AGENT,
        { read_id: readId, reply: { ...cited(ID(1)), gaps: [LEAK] }, model: "m/x" },
        ASKED,
        leaky,
      ),
    ).rejects.toThrow(/gap/);
    expect(allEvents(db)).toHaveLength(before);
  });

  test("a gap in the words of the question is kept when the question is given", async () => {
    const { deps, readId } = await workspace();
    const r = await answerTwin(
      deps,
      DANAS_AGENT,
      {
        read_id: readId,
        question: QUESTION,
        reply: { ...cited(ID(1)), gaps: ["the zanzibar launch"] },
        model: "m/x",
      },
      ASKED,
      render,
    );
    expect(r.answer?.gaps).toEqual(["the zanzibar launch"]);
  });
});

describe("TW17 review, finding 9: one answer per ask, unless it supersedes", () => {
  test("a second answer is refused with one deny event naming the first; one naming it supersedes", async () => {
    const { deps, readId, db } = await workspace();
    const first = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x" },
      ASKED,
      render,
    );
    expect(first.outcome).toBe("answered");
    const again = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x" },
      ASKED,
      render,
    );
    expect(again.outcome).toBe("denied");
    expect(again.answer).toBeNull();
    expect(again.policy_id).toBe(TWIN_ANSWER_ANSWERED_ID);
    expect(again.message).toContain(first.item_id as string);
    // A check says the same, writing nothing.
    const before = allEvents(db).length;
    const checked = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x", check: true },
      ASKED,
      render,
    );
    expect(checked.outcome).toBe("denied");
    expect(allEvents(db)).toHaveLength(before);
    // Superseding the first by its id is answered, and the record names it.
    const next = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x", supersedes: first.item_id as string },
      ASKED,
      render,
    );
    expect(next.outcome).toBe("answered");
    const [, second] = twinAnswersOf(allEvents(db), DANA.id);
    expect(second?.record.replaces).toBe(first.item_id);
    // Superseding a record that is not the latest is refused.
    const stale = await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x", supersedes: first.item_id as string },
      ASKED,
      render,
    );
    expect(stale.policy_id).toBe(TWIN_ANSWER_ANSWERED_ID);
    const record = disclosures(deps, DANA, ANSWERED);
    expect(
      record.entries.filter((e) => e.kind === "answer").map((e) => e.answer?.replaces),
    ).toEqual([null, first.item_id]);
  });
});

describe("TW17 review, improvement: the person's unanswered asks", () => {
  test("lists each ask of the person's twin by another with no answer yet, newest first; anyone else gets none", async () => {
    const { deps, readId, plane, db } = await workspace();
    const kims = await twinEvidence(plane, KIM, DANA.id, QUESTION, SOON);
    const before = allEvents(db).length;
    const open = twinUnansweredAsks(deps, DANAS_AGENT, ANSWERED);
    expect(open.map((a) => [a.read_id, a.asker])).toEqual([
      [kims.evidence.read_id, KIM.id],
      [readId, SAM.id],
    ]);
    expect(open[1]?.item_count).toBe(2);
    expect(open[0]?.item_count).toBe(0);
    await answerTwin(
      deps,
      DANAS_AGENT,
      { read_id: readId, reply: cited(ID(1)), model: "m/x" },
      ANSWERED,
      render,
    );
    expect(twinUnansweredAsks(deps, DANA, ANSWERED).map((a) => a.read_id)).toEqual([
      kims.evidence.read_id,
    ]);
    for (const who of [SAM, KIM]) expect(twinUnansweredAsks(deps, who, ANSWERED)).toEqual([]);
    // A listing appends nothing but the answer it was asked to record.
    expect(allEvents(db).length).toBe(before + 1);
  });
});
