// Card TW18 (ADR 0063, decisions 7 and 9; ADR 0053 as cards TW16 and TW18
// amend it): hold for the owner before an answer leaves. A person marks a
// facet, an asker, or every answer review-first; the twin's answer such a
// mark covers is written as a held candidate, model content of the person's
// own scope, and opens one request in the person's queue; the asker is given
// nothing yet. The owner releases it (a close that is not a promotion: the
// held version's next version, retired, holds the text as delivered, its
// label saying the person reviewed it), edits it (the person's own
// superseding version, checked by the citation check again, then released),
// or declines it (the asker gets the one refusal). Unanswered, the sweep
// expires it. The asker receives a copy of the text, never the item; the
// held item stays model, private and ungrantable. An agent under the
// person's delegated authority may make each act (the lead's rule of
// 2026-12-09), and each such act leaves the person a notice. The marks live
// in a side table registered for erasure, so an offboarding of the person
// or of an asker leaves no row naming them. A log with no hold is what it
// was, byte for byte (answer-hold.golden.json).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents } from "../../../src/events.ts";
import {
  APPROVAL_OFF_ID,
  APPROVAL_REFUSED_ID,
  APPROVAL_STALE_ID,
} from "../../../src/plane/approvals.ts";
import { disclosures } from "../../../src/plane/disclosures.ts";
import {
  clearReviewFirst,
  editHeldAnswer,
  HOLD_EVIDENCE_ID,
  HOLD_MARK_ID,
  HOLD_PROMOTE_ID,
  HOLD_SOURCE_ID,
  HOLD_UNCITED_ID,
  HOLD_UNKNOWN_ID,
  HOLD_UNMARK_ID,
  HOLD_WRITE_ID,
  heldAnswers,
  markReviewFirst,
  REVIEW_MARK_TABLE,
  releaseHeldAnswer,
  reviewMarks,
  twinDeliveries,
} from "../../../src/plane/hold.ts";
import { listNotices } from "../../../src/plane/notices.ts";
import { type PlanRequest, planPersonAct } from "../../../src/plane/person-acts.ts";
import { twinEvidence } from "../../../src/plane/twin.ts";
import {
  answerTwin,
  type RenderedTwinAnswer,
  TWIN_ANSWER_HELD_ID,
  type TwinAnswerRenderer,
  twinAnswersOf,
  twinAsksAwaitingReview,
  twinUnansweredAsks,
} from "../../../src/plane/twin-answer.ts";
import { heldUntrusted } from "../../../src/plane/write.ts";
import { createPlane, offboard, type PlaneDeps } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import {
  actOfPlan,
  clauseIn,
  DELEGATED_PLAN_ID,
  DELEGATED_STALE_ID,
  plans,
} from "../../../src/policy/person-acts.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { PERSON_TABLES } from "../../../src/side-tables.ts";
import { addSeconds } from "../../../src/time.ts";
import { noHoldGolden } from "./answer-hold-workload.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const WEEK = 7 * 86_400;
/** The twin profile with an approval route for the person level: the owner decides, within a week. */
const ROUTED: Policy = {
  ...TWIN,
  id: "profile.twin+holds",
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: WEEK }] },
};

const WRITTEN = "2026-11-16T00:00:00Z";
const MARKED = "2026-12-09T08:00:00Z";
const ASKED = "2026-12-09T09:00:00Z";
const ANSWERED = "2026-12-09T09:05:00Z";
const REVIEWED = "2026-12-09T10:00:00Z";
const DUE = addSeconds(ANSWERED, WEEK + 60) as string;
const LIVE = "2027-03-01T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const QUESTION = "the payments rewrite";
const MODEL = "scripted/scripted-1";

const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
  source: "user",
});
const DANA = person("dana");
/** Dana's agent session: its content actor, and its authority actor (Dana as user). */
const DANAS_AGENT: Actor = { ...DANA, source: "model" };
const SAM = person("sam");
const KIM = person("kim");

const EXPERTISE = ID(1);
const PROJECT = ID(2);

function fact(n: number, facet: string, key: string, value: string, to: string[]): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: { facet, key, value },
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: to.map((t) => ({
      to: t,
      class: "semantic" as const,
      mode: "read" as const,
      expires: LIVE,
    })),
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/**
 * A renderer of the shape card TW15's gives: the check's text under the
 * label, which says the person reviewed it when the release names its event.
 */
const render: TwinAnswerRenderer = (evidence, check, _reply, model, review) => {
  const answer = check.outcome === "answer";
  const label = answer
    ? `An AI twin of dana wrote this. ${review === undefined ? "dana has not reviewed it." : review.by === "agent" ? "dana's agent released it under dana's delegated authority; dana has not reviewed it." : "dana reviewed it before it was sent."}`
    : "An AI system sent this reply about dana. dana has not reviewed it.";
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
      owner_reviewed: review !== undefined && review.by !== "agent",
      review_ref: review?.ref ?? null,
      labelled: true,
      ...(review?.by === "agent" ? { review_by: "agent" as const } : {}),
    },
  };
  return shown;
};

const prose = (id: string, words = "the payments rewrite uses Rust") => ({
  answer: `Dana's twin: according to Dana, ${words} [${id}].`,
  citations: [id],
});

async function world(policy: Policy = ROUTED) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => ID(900_000 + ++n),
  };
  const plane = createPlane(deps);
  for (const it of [
    fact(1, "expertise", "languages", "Rust and TypeScript for the payments rewrite", [
      SAM.id,
      KIM.id,
    ]),
    fact(2, "projects", "current", "the payments rewrite ships in January", [SAM.id, KIM.id]),
  ]) {
    const w = await plane.write(DANA, it, WRITTEN);
    expect(w.event.decision, w.event.reason).toBe("allow");
  }
  return { db, deps, plane };
}

/** Asker's ask of Dana's twin at ASKED, and Dana's agent's answer citing `id` at ANSWERED. */
async function askAndAnswer(
  w: Awaited<ReturnType<typeof world>>,
  asker: Actor,
  id: string,
  words?: string,
) {
  const ask = await twinEvidence(w.plane, asker, DANA.id, QUESTION, ASKED);
  expect(ask.evidence.items.map((i) => i.item_id)).toContain(id);
  const answered = await answerTwin(
    w.deps,
    DANAS_AGENT,
    { read_id: ask.evidence.read_id, reply: prose(id, words), model: MODEL },
    ANSWERED,
    render,
  );
  return { readId: ask.evidence.read_id, answered };
}

/** Dana marks her expertise facet review-first, at MARKED. */
async function markExpertise(deps: PlaneDeps, who: Actor = DANA) {
  const marked = await markReviewFirst(deps, who, { facet: "expertise" }, MARKED);
  expect(marked.decision, marked.event.reason).toBe("allow");
  return marked;
}

const since = (deps: PlaneDeps, seq: number) => allEvents(deps.db).filter((e) => e.seq > seq);
const head = (deps: PlaneDeps) => allEvents(deps.db).at(-1)?.seq ?? 0;

describe("TW18: review-first marks", () => {
  test("the owner marks a facet, an asker or every answer, each one gate event naming no scope; the list is hers alone", async () => {
    const { deps } = await world();
    const facet = await markExpertise(deps);
    expect(facet.event.policy_id).toBe(HOLD_MARK_ID);
    expect(facet.event.op).toBe("gate");
    expect(facet.event.scope_to).toBeNull();
    expect(facet.event.item_id).toBeNull();
    expect(facet.mark).toMatchObject({ person: DANA.id, target: "facet", facet: "expertise" });
    const asker = await markReviewFirst(deps, DANA, { asker: KIM.id }, MARKED);
    expect(asker.mark).toMatchObject({ target: "asker", asker: KIM.id });
    const all = await markReviewFirst(deps, DANA, { all: true }, MARKED);
    expect(all.mark).toMatchObject({ target: "all" });
    const mine = reviewMarks(deps, DANA, MARKED);
    expect(mine.answered).toBe(true);
    expect(mine.marks.map((m) => m.target)).toEqual(["facet", "asker", "all"]);
    // Nobody else is shown Dana's marks, the marked asker included.
    expect(reviewMarks(deps, KIM, MARKED).marks).toEqual([]);
    expect(reviewMarks(deps, SAM, MARKED).marks).toEqual([]);
    // Clearing one is one gate event; the row is gone.
    const cleared = await clearReviewFirst(deps, DANA, all.mark?.id as string, MARKED);
    expect(cleared.decision, cleared.event.reason).toBe("allow");
    expect(cleared.event.policy_id).toBe(HOLD_UNMARK_ID);
    expect(reviewMarks(deps, DANA, MARKED).marks.map((m) => m.target)).toEqual(["facet", "asker"]);
  });

  test("marking needs the owner, as user, under an approval route that names the owner", async () => {
    // The twin profile as registered sets no approval block: no hold could be released, so none is set.
    const bare = await world(TWIN);
    const off = await markReviewFirst(bare.deps, DANA, { facet: "expertise" }, MARKED);
    expect(off.decision).toBe("deny");
    expect(off.event.policy_id).toBe(APPROVAL_OFF_ID);
    expect(reviewMarks(bare.deps, DANA, MARKED).marks).toEqual([]);
    const { deps } = await world();
    // The agent's content actor makes no governance act.
    const model = await markReviewFirst(deps, DANAS_AGENT, { facet: "expertise" }, MARKED);
    expect(model.decision).toBe("deny");
    expect(model.event.policy_id).toBe(HOLD_SOURCE_ID);
    // Another person cannot clear Dana's mark: refused as for an id the log never held, naming no scope.
    const mark = await markExpertise(deps);
    const other = await clearReviewFirst(deps, KIM, mark.mark?.id as string, MARKED);
    const none = await clearReviewFirst(deps, KIM, ID(4242), MARKED);
    expect(other.decision).toBe("deny");
    expect(other.event.policy_id).toBe(HOLD_UNKNOWN_ID);
    expect(other.event.scope_to).toBeNull();
    expect(none.event.reason.replace(ID(4242), "<id>")).toBe(
      other.event.reason.replace(mark.mark?.id as string, "<id>"),
    );
    expect(reviewMarks(deps, DANA, MARKED).marks).toHaveLength(1);
    // A malformed target is refused before the log is touched.
    await expect(markReviewFirst(deps, DANA, { facet: "salary" } as never, MARKED)).rejects.toThrow(
      InvalidCallError,
    );
  });
});

describe("TW18: the hold", () => {
  test("a marked facet holds an answer citing it: one held candidate, one request in Dana's queue, nothing for the asker", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const before = head(w.deps);
    const { answered } = await askAndAnswer(w, SAM, EXPERTISE);
    expect(answered.outcome).toBe("held");
    expect(answered.released).toBe(false);
    expect(answered.answer).toBeNull();
    const written = since(w.deps, before).filter((e) => e.op === "write");
    expect(written).toHaveLength(1);
    const [event] = written;
    expect(event?.decision).toBe("allow");
    expect(event?.item?.status).toBe("candidate");
    expect(event?.item?.provenance.kind).toBe("model");
    expect(event?.item?.scope).toBe(DANA.id);
    expect(event?.item?.grants).toEqual([]);
    // One request, in Dana's queue alone, marked a held answer with its asker.
    const queue = (await w.plane.approvals(DANA, ANSWERED)).filter(
      (r) => r.item_id === answered.item_id,
    );
    expect(queue).toHaveLength(1);
    expect(queue[0]?.state).toBe("pending");
    expect(queue[0]?.hold?.asker).toBe(SAM.id);
    expect(queue[0]?.hold?.cited_item_ids).toEqual([EXPERTISE]);
    expect(queue[0]?.may_decide).toBe(true);
    expect(queue[0]?.expires_at).toBe(addSeconds(ANSWERED, WEEK));
    expect(
      (await w.plane.approvals(SAM, ANSWERED)).some((r) => r.item_id === answered.item_id),
    ).toBe(false);
    // The owner's list names the mark that held it and the text as held.
    const held = heldAnswers(w.deps, DANA, ANSWERED);
    expect(held.held).toHaveLength(1);
    expect(held.held[0]).toMatchObject({
      item_id: answered.item_id,
      asker: SAM.id,
      state: "pending",
      cited_item_ids: [EXPERTISE],
    });
    expect(held.held[0]?.text).toContain("has not reviewed it");
    expect(held.held[0]?.marks.map((m) => m.facet)).toEqual(["expertise"]);
    // The asker receives nothing yet; the answer is not in the owner's record as told.
    expect(twinDeliveries(w.deps, SAM, ANSWERED)).toEqual([]);
    expect(twinAnswersOf(allEvents(w.db), DANA.id)).toEqual([]);
    // The held item is never returned to the asker.
    const read = await w.plane.readById(SAM, answered.item_id as string, { at: ANSWERED });
    expect(read.items).toEqual([]);
  });

  test("an asker or facet with no mark is answered as card TW17 answers", async () => {
    const w = await world();
    await markExpertise(w.deps);
    // A project fact is not of the marked facet: given at once.
    const project = await askAndAnswer(w, KIM, PROJECT, "the payments rewrite ships in January");
    // Kim's evidence holds the expertise fact too: the mark holds every answer from such evidence.
    expect(project.answered.outcome).toBe("held");
    // Clear it, and the same answer is given.
    const marks = reviewMarks(w.deps, DANA, ANSWERED).marks;
    await clearReviewFirst(w.deps, DANA, marks[0]?.id as string, ANSWERED);
    const again = await askAndAnswer(w, SAM, PROJECT, "the payments rewrite ships in January");
    expect(again.answered.outcome).toBe("answered");
    expect(again.answered.released).toBe(true);
    // An asker mark holds only that asker's answers.
    const marked = await markReviewFirst(w.deps, DANA, { asker: KIM.id }, ANSWERED);
    expect(marked.decision).toBe("allow");
    const samAgain = await twinEvidence(w.plane, SAM, DANA.id, QUESTION, REVIEWED);
    const kimAgain = await twinEvidence(w.plane, KIM, DANA.id, QUESTION, REVIEWED);
    const toSam = await answerTwin(
      w.deps,
      DANAS_AGENT,
      { read_id: samAgain.evidence.read_id, reply: prose(PROJECT), model: MODEL },
      REVIEWED,
      render,
    );
    const toKim = await answerTwin(
      w.deps,
      DANAS_AGENT,
      { read_id: kimAgain.evidence.read_id, reply: prose(PROJECT), model: MODEL },
      REVIEWED,
      render,
    );
    expect(toSam.outcome).toBe("answered");
    expect(toKim.outcome).toBe("held");
  });

  test("the one refusal is never held: nothing of the evidence leaves with it", async () => {
    const w = await world();
    await markReviewFirst(w.deps, DANA, { all: true }, MARKED);
    const ask = await twinEvidence(w.plane, SAM, DANA.id, QUESTION, ASKED);
    const r = await answerTwin(
      w.deps,
      DANAS_AGENT,
      { read_id: ask.evidence.read_id, reply: { answer: "Dana is busy." }, model: MODEL },
      ANSWERED,
      render,
    );
    expect(r.outcome).toBe("refused");
    expect(r.released).toBe(true);
  });

  test("a mark under a policy whose route no longer names the owner holds nothing back: the answer is not given", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const noRoute: PlaneDeps = { ...w.deps, policy: TWIN };
    const ask = await twinEvidence(w.plane, SAM, DANA.id, QUESTION, ASKED);
    const r = await answerTwin(
      noRoute,
      DANAS_AGENT,
      { read_id: ask.evidence.read_id, reply: prose(EXPERTISE), model: MODEL },
      ANSWERED,
      render,
    );
    expect(r.outcome).toBe("denied");
    expect(r.released).toBe(false);
    expect(r.answer).toBeNull();
    expect(r.policy_id).toBe(TWIN_ANSWER_HELD_ID);
    expect(twinAnswersOf(allEvents(w.db), DANA.id)).toEqual([]);
  });

  test("while held, a second answer to the same ask is refused: the owner releases, edits or declines it", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { readId } = await askAndAnswer(w, SAM, EXPERTISE);
    const second = await answerTwin(
      w.deps,
      DANAS_AGENT,
      { read_id: readId, reply: prose(PROJECT), model: MODEL },
      REVIEWED,
      render,
    );
    expect(second.outcome).toBe("denied");
    expect(heldAnswers(w.deps, DANA, REVIEWED).held).toHaveLength(1);
  });
});

describe("TW18's fix pass: an ask whose answer is held is no unanswered ask (review item 3)", () => {
  test("a held or declined answer's ask leaves the unanswered list; a held one is awaiting review; an expired one is unanswered again", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const sam = await askAndAnswer(w, SAM, EXPERTISE);
    const kim = await askAndAnswer(w, KIM, EXPERTISE);
    expect(twinUnansweredAsks(w.deps, DANA, REVIEWED)).toEqual([]);
    expect(
      twinAsksAwaitingReview(w.deps, DANA, REVIEWED).map((a) => [a.read_id, a.asker, a.item_id]),
    ).toEqual([
      [kim.readId, KIM.id, kim.answered.item_id],
      [sam.readId, SAM.id, sam.answered.item_id],
    ]);
    // Anyone else, the askers included, is shown none.
    expect(twinAsksAwaitingReview(w.deps, SAM, REVIEWED)).toEqual([]);
    // Declined: closed to further answers, so neither unanswered nor awaiting review.
    await w.plane.refuse(DANA, kim.answered.item_id as string, "no", REVIEWED);
    expect(twinAsksAwaitingReview(w.deps, DANA, REVIEWED).map((a) => a.read_id)).toEqual([
      sam.readId,
    ]);
    expect(twinUnansweredAsks(w.deps, DANA, REVIEWED)).toEqual([]);
    // Expired: the twin may answer again, so the ask is unanswered again.
    await w.plane.expireRequests(DANA, DANA.id, DUE);
    expect(twinAsksAwaitingReview(w.deps, DANA, DUE)).toEqual([]);
    expect(twinUnansweredAsks(w.deps, DANA, DUE).map((a) => a.read_id)).toEqual([sam.readId]);
  });
});

describe("TW18: the owner's release, edit and decline", () => {
  test("Dana's release delivers a copy of the text to that asker alone, never the item, labelled as reviewed", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered, readId } = await askAndAnswer(w, SAM, EXPERTISE);
    const heldId = answered.item_id as string;
    const released = await releaseHeldAnswer(w.deps, DANA, heldId, REVIEWED, render, {
      reviewedVersion: 1,
    });
    expect(released.outcome, released.message).toBe("released");
    expect(released.event.decision).toBe("allow");
    // The close is not a promotion: the next version is retired and holds the text as delivered.
    expect(released.event.op).toBe("write");
    expect(released.event.item?.status).toBe("retired");
    expect(released.event.item?.version).toBe(2);
    expect(released.event.item?.provenance.kind).toBe("model");
    expect(released.delivered?.stamp.owner_reviewed).toBe(true);
    expect(released.delivered?.stamp.review_ref).toBe(released.event.id);
    expect(released.delivered?.text).toContain("dana reviewed it before it was sent.");
    // The request closed as released.
    const request = (await w.plane.approvals(DANA, REVIEWED)).find((r) => r.item_id === heldId);
    expect(request?.state).toBe("released");
    expect(request?.closed_by).toBe(released.event.id);
    // Sam receives the copy; nobody else does; no item id of Dana's record goes with it.
    const toSam = twinDeliveries(w.deps, SAM, REVIEWED);
    expect(toSam).toHaveLength(1);
    expect(toSam[0]).toMatchObject({
      person: DANA.id,
      read_id: readId,
      state: "released",
      text: released.delivered?.text,
      delivery_id: released.event.id,
    });
    expect(JSON.stringify(toSam)).not.toContain(heldId);
    expect(twinDeliveries(w.deps, KIM, REVIEWED)).toEqual([]);
    expect(twinDeliveries(w.deps, DANA, REVIEWED)).toEqual([]);
    // The item itself never reaches Sam, released or not.
    const read = await w.plane.readById(SAM, heldId, { at: REVIEWED });
    expect(read.items).toEqual([]);
    // The owner's record lists the released answer as told to Sam (card TW14).
    const told = twinAnswersOf(allEvents(w.db), DANA.id);
    expect(told.map((t) => [t.item_id, t.record.asker])).toEqual([[heldId, SAM.id]]);
    const record = disclosures(w.deps, DANA, REVIEWED);
    expect(JSON.stringify(record)).toContain(heldId);
    // Released once: a second release is refused.
    const twice = await releaseHeldAnswer(w.deps, DANA, heldId, REVIEWED, render);
    expect(twice.outcome).toBe("denied");
  });

  test("an edit is Dana's own superseding version, checked again, then released; an uncited edit is refused", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered } = await askAndAnswer(w, SAM, EXPERTISE);
    const heldId = answered.item_id as string;
    const uncited = await editHeldAnswer(
      w.deps,
      DANA,
      heldId,
      { reply: { answer: "Dana knows many languages." } },
      REVIEWED,
      render,
    );
    expect(uncited.outcome).toBe("denied");
    expect(uncited.event.policy_id).toBe(HOLD_UNCITED_ID);
    const edited = await editHeldAnswer(
      w.deps,
      DANA,
      heldId,
      {
        reply: prose(EXPERTISE, "the payments rewrite is written in Rust, with TypeScript tooling"),
      },
      REVIEWED,
      render,
      { reviewedVersion: 1 },
    );
    expect(edited.outcome, edited.message).toBe("edited");
    expect(edited.event.item?.version).toBe(2);
    expect(edited.event.item?.status).toBe("candidate");
    // Dana's own words: her version, user-sourced; still held, never grantable.
    expect(edited.event.item?.provenance.kind).toBe("user");
    const grant = await w.plane.changeGrants(
      DANA,
      heldId,
      { add: [{ to: SAM.id, class: "episodic", mode: "read", expires: LIVE }] },
      REVIEWED,
    );
    // Never grantable: a grant on a candidate in its owner's scope waits for
    // an acceptance that never comes (card TW3), and the version held the
    // twin's words, which the held-untrusted rule refuses for good.
    expect(grant.decision).toBe("deny");
    expect(grant.event.policy_id).toBe("engram/grant/candidate");
    expect(heldUntrusted(w.db, heldId)).toBe("model");
    const pending = heldAnswers(w.deps, DANA, REVIEWED).held.find((h) => h.item_id === heldId);
    expect(pending?.version).toBe(2);
    expect(pending?.state).toBe("pending");
    // A release pinned to the version before the edit is stale.
    const stale = await releaseHeldAnswer(w.deps, DANA, heldId, REVIEWED, render, {
      reviewedVersion: 1,
    });
    expect(stale.outcome).toBe("denied");
    expect(stale.event.policy_id).toBe(APPROVAL_STALE_ID);
    const released = await releaseHeldAnswer(w.deps, DANA, heldId, REVIEWED, render, {
      reviewedVersion: 2,
    });
    expect(released.outcome, released.message).toBe("released");
    expect(released.event.item?.provenance.kind).toBe("user");
    const [delivered] = twinDeliveries(w.deps, SAM, REVIEWED);
    expect(delivered?.text).toContain("with TypeScript tooling");
    expect(delivered?.text).toContain("dana reviewed it before it was sent.");
  });

  test("a decline closes the request; the asker gets the one refusal, never the owner's reason", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered, readId } = await askAndAnswer(w, SAM, EXPERTISE);
    const heldId = answered.item_id as string;
    const declined = await w.plane.refuse(DANA, heldId, "not something I discuss", REVIEWED);
    expect(declined.decision).toBe("allow");
    expect(declined.event.op).toBe("retire");
    expect(declined.event.policy_id).toBe(APPROVAL_REFUSED_ID);
    const request = (await w.plane.approvals(DANA, REVIEWED)).find((r) => r.item_id === heldId);
    expect(request?.state).toBe("denied");
    const toSam = twinDeliveries(w.deps, SAM, REVIEWED);
    expect(toSam).toEqual([
      {
        person: DANA.id,
        read_id: readId,
        state: "refused",
        // The fix pass (review item 2): a decline reads as an expiry does, timed at the hold.
        at: ANSWERED,
        text: null,
        stamp: null,
        delivery_id: null,
      },
    ]);
    expect(JSON.stringify(toSam)).not.toContain("not something I discuss");
    // Declined: a release is refused, and so is a further answer to that ask.
    expect((await releaseHeldAnswer(w.deps, DANA, heldId, REVIEWED, render)).outcome).toBe(
      "denied",
    );
    const again = await answerTwin(
      w.deps,
      DANAS_AGENT,
      { read_id: readId, reply: prose(PROJECT), model: MODEL },
      REVIEWED,
      render,
    );
    expect(again.outcome).toBe("denied");
  });

  test("the sweep expires it; the asker gets the one refusal", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered, readId } = await askAndAnswer(w, SAM, EXPERTISE);
    const swept = await w.plane.expireRequests(DANA, DANA.id, DUE);
    expect(swept.expired).toEqual([answered.item_id]);
    const late = await releaseHeldAnswer(w.deps, DANA, answered.item_id as string, DUE, render);
    expect(late.outcome).toBe("denied");
    expect(twinDeliveries(w.deps, SAM, DUE)).toMatchObject([
      { person: DANA.id, read_id: readId, state: "refused", text: null },
    ]);
  });

  test("only its owner, as user, decides it: anyone else is refused as for an id the log never held", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered } = await askAndAnswer(w, SAM, EXPERTISE);
    const heldId = answered.item_id as string;
    for (const who of [SAM, KIM]) {
      const r = await releaseHeldAnswer(w.deps, who, heldId, REVIEWED, render);
      const n = await releaseHeldAnswer(w.deps, who, ID(4243), REVIEWED, render);
      expect(r.outcome).toBe("denied");
      expect(r.event.policy_id).toBe(HOLD_UNKNOWN_ID);
      expect(r.event.scope_to).toBeNull();
      expect(r.event.reason.replace(heldId, "<id>")).toBe(n.event.reason.replace(ID(4243), "<id>"));
      expect(r.delivered).toBeNull();
    }
    const model = await releaseHeldAnswer(w.deps, DANAS_AGENT, heldId, REVIEWED, render);
    expect(model.outcome).toBe("denied");
    expect(model.event.policy_id).toBe(HOLD_SOURCE_ID);
    expect(twinDeliveries(w.deps, SAM, REVIEWED)).toEqual([]);
  });

  test("released only while its evidence still stands: a withheld cited item refuses the release", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered } = await askAndAnswer(w, SAM, EXPERTISE);
    const kept = await w.plane.withhold(DANA, { item_id: EXPERTISE }, REVIEWED);
    expect(kept.decision).toBe("allow");
    const r = await releaseHeldAnswer(w.deps, DANA, answered.item_id as string, REVIEWED, render);
    expect(r.outcome).toBe("denied");
    expect(r.event.policy_id).toBe(HOLD_EVIDENCE_ID);
    expect(twinDeliveries(w.deps, SAM, REVIEWED)).toEqual([]);
  });

  test("the held item stays model, private and ungrantable, and is never promoted or rewritten", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const { answered } = await askAndAnswer(w, SAM, EXPERTISE);
    const heldId = answered.item_id as string;
    const grant = await w.plane.changeGrants(
      DANA,
      heldId,
      { add: [{ to: SAM.id, class: "episodic", mode: "read", expires: LIVE }] },
      REVIEWED,
    );
    expect(grant.decision).toBe("deny");
    const promoted = await w.plane.promote(DANA, heldId, DANA.id, REVIEWED, { review: true });
    expect(promoted.decision).toBe("deny");
    expect(promoted.event.policy_id).toBe(HOLD_PROMOTE_ID);
    const [current] = allEvents(w.db)
      .filter((e) => e.item_id === heldId && e.item)
      .map((e) => e.item as MemoryItem);
    const rewrite = await w.plane.write(
      DANAS_AGENT,
      { ...(current as MemoryItem), content: "a rewrite", status: "active" } as MemoryItem,
      REVIEWED,
    );
    expect(rewrite.event.decision).toBe("deny");
    expect(rewrite.event.policy_id).toBe(HOLD_WRITE_ID);
    expect(heldAnswers(w.deps, DANA, REVIEWED).held[0]?.state).toBe("pending");
  });
});

describe("TW18: under the person's delegated authority, as card TW62's person acts (ADR 0071)", () => {
  /** The plan core words for a hold act of Dana's now, as POST /acts/plan answers it. */
  const planOf = (w: Awaited<ReturnType<typeof world>>, request: PlanRequest) =>
    planPersonAct(w.deps, DANA, request, REVIEWED).plan as string;
  const asAgent = (plan: string | undefined) => ({
    delegated: true as const,
    ...(plan === undefined ? {} : { plan }),
  });

  test("core words a plan for each hold act of the owner's own, and none for anyone else's", async () => {
    const w = await world();
    const mark = await markExpertise(w.deps);
    const sam = await askAndAnswer(w, SAM, EXPERTISE);
    const id = sam.answered.item_id as string;
    expect(planOf(w, { act: "hold-release", id })).toBe(
      `release held answer ${id} v1 to ${SAM.id}`,
    );
    expect(planOf(w, { act: "hold-decline", id })).toBe(
      `decline held answer ${id} v1 to ${SAM.id}`,
    );
    expect(planOf(w, { act: "hold-edit", id, answer: "x" })).toMatch(
      new RegExp(`^edit held answer ${id} v1 to ${SAM.id} as sha256:`),
    );
    expect(planOf(w, { act: "hold-unmark", id: mark.mark?.id as string })).toBe(
      `clear review-first mark ${mark.mark?.id} of ${DANA.id}, set at seq ${mark.mark?.set_seq}`,
    );
    expect(planOf(w, { act: "hold-mark", asker: KIM.id })).toBe(
      `hold for review answers to ${KIM.id} of ${DANA.id}`,
    );
    // Anyone else, and an id the log never held, get no plan, alike.
    for (const who of [SAM, KIM])
      expect(planPersonAct(w.deps, who, { act: "hold-release", id }, REVIEWED).plan).toBeNull();
    expect(planOf(w, { act: "hold-release", id: ID(4244) })).toBeNull();
    // Each act names its own words, so a notice names its act.
    expect(actOfPlan(planOf(w, { act: "hold-release", id }))).toBe("hold-release");
    expect(actOfPlan(planOf(w, { act: "hold-decline", id }))).toBe("hold-decline");
    expect(actOfPlan(planOf(w, { act: "hold-edit", id, answer: "x" }))).toBe("hold-edit");
    expect(actOfPlan(planOf(w, { act: "hold-mark", all: true }))).toBe("hold-mark");
    expect(actOfPlan(planOf(w, { act: "hold-unmark", id: mark.mark?.id as string }))).toBe(
      "hold-unmark",
    );
  });

  test("an agent's act names its plan: none refused, a stale one refused, the plan's act allowed with the clause and one notice", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const sam = await askAndAnswer(w, SAM, EXPERTISE);
    const kim = await askAndAnswer(w, KIM, EXPERTISE);
    const samId = sam.answered.item_id as string;
    const kimId = kim.answered.item_id as string;
    // No plan: refused, nothing done.
    const none = await releaseHeldAnswer(w.deps, DANA, samId, REVIEWED, render, asAgent(undefined));
    expect(none.outcome).toBe("denied");
    expect(none.event.policy_id).toBe(DELEGATED_PLAN_ID);
    // A plan made on version 1, then the agent's edit: version 2 stands, so the old plan is stale.
    const v1 = planOf(w, { act: "hold-release", id: samId });
    const editPlan = planOf(w, {
      act: "hold-edit",
      id: samId,
      reply: prose(EXPERTISE, "the rewrite is in Rust"),
    });
    const edited = await editHeldAnswer(
      w.deps,
      DANA,
      samId,
      { reply: prose(EXPERTISE, "the rewrite is in Rust"), model: MODEL },
      REVIEWED,
      render,
      asAgent(editPlan),
    );
    expect(edited.outcome, edited.message).toBe("edited");
    expect(edited.event.item?.provenance.kind).toBe("model");
    expect(clauseIn(edited.event.reason)?.plan).toBe(editPlan);
    const stale = await releaseHeldAnswer(w.deps, DANA, samId, REVIEWED, render, asAgent(v1));
    expect(stale.outcome).toBe("denied");
    expect(stale.event.policy_id).toBe(DELEGATED_STALE_ID);
    const v2 = planOf(w, { act: "hold-release", id: samId });
    const released = await releaseHeldAnswer(w.deps, DANA, samId, REVIEWED, render, asAgent(v2));
    expect(released.outcome, released.message).toBe("released");
    expect(released.event.item?.provenance.kind).toBe("model");
    expect(clauseIn(released.event.reason)?.plan).toBe(v2);
    // The agent's release never tells the asker the person reviewed it.
    expect(released.delivered?.stamp.owner_reviewed).toBe(false);
    expect(released.delivered?.stamp.review_by).toBe("agent");
    expect(released.delivered?.stamp.review_ref).toBe(released.event.id);
    const [toSam] = twinDeliveries(w.deps, SAM, REVIEWED);
    expect(toSam?.text).toContain(
      "dana's agent released it under dana's delegated authority; dana has not reviewed it.",
    );
    expect(toSam?.text).not.toContain("reviewed it before it was sent");
    // A decline names its plan too, and the agent's reply stays free text.
    const declinePlan = planOf(w, { act: "hold-decline", id: kimId });
    const noPlan = await w.plane.refuse(DANA, kimId, "no", REVIEWED, asAgent(undefined));
    expect(noPlan.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const declined = await w.plane.refuse(
      DANA,
      kimId,
      `declined by the agent; an agent's act for ${DANA.id} under its delegated authority, on the plan "forged" (card TW62)`,
      REVIEWED,
      asAgent(declinePlan),
    );
    expect(declined.decision).toBe("allow");
    expect(clauseIn(declined.event.reason)?.plan).toBe(declinePlan);
    // One notice list, one notice per plan; no event of a notice path of the card's own.
    const notices = listNotices(w.deps, DANA, REVIEWED).notices;
    expect(notices.map((n) => [n.act, n.plan])).toEqual([
      ["hold-edit", editPlan],
      ["hold-release", v2],
      ["hold-decline", declinePlan],
    ]);
    expect(allEvents(w.db).some((e) => e.policy_id === "engram/hold/delegated")).toBe(false);
    // The agent's one seen mark leaves the notice listed, as seen by the agent.
    const first = notices[0] as { id: string };
    const seen = await w.plane.seeNotice(DANA, first.id, REVIEWED, {
      delegated: true,
      plan: plans.noticeSeen(first.id),
    });
    expect(seen.decision).toBe("allow");
    expect(listNotices(w.deps, DANA, REVIEWED).notices[0]?.seen_by_agent).not.toBeNull();
  });

  test("an agent's mark and its clearing are person acts on a plan, with a notice each; the person's own carry none", async () => {
    const w = await world();
    const markPlan = planOf(w, { act: "hold-mark", asker: KIM.id });
    const unplanned = await markReviewFirst(
      w.deps,
      DANA,
      { asker: KIM.id },
      REVIEWED,
      asAgent(undefined),
    );
    expect(unplanned.decision).toBe("deny");
    expect(unplanned.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const set = await markReviewFirst(w.deps, DANA, { asker: KIM.id }, REVIEWED, asAgent(markPlan));
    expect(set.decision, set.event.reason).toBe("allow");
    expect(clauseIn(set.event.reason)?.plan).toBe(markPlan);
    const clearPlan = planOf(w, { act: "hold-unmark", id: set.mark?.id as string });
    const cleared = await clearReviewFirst(
      w.deps,
      DANA,
      set.mark?.id as string,
      REVIEWED,
      asAgent(clearPlan),
    );
    expect(cleared.decision).toBe("allow");
    expect(clauseIn(cleared.event.reason)?.plan).toBe(clearPlan);
    expect(listNotices(w.deps, DANA, REVIEWED).notices.map((n) => n.act)).toEqual([
      "hold-mark",
      "hold-unmark",
    ]);
    // Dana's own mark names no plan, carries no clause and raises no notice.
    const own = await markExpertise(w.deps);
    expect(clauseIn(own.event.reason)).toBeNull();
    expect(listNotices(w.deps, DANA, REVIEWED).notices).toHaveLength(2);
    // Asked of a surface that is not delegated, a plan or an answer is refused before the log.
    await expect(
      markReviewFirst(w.deps, DANA, { all: true }, REVIEWED, { asked: "elicitation" }),
    ).rejects.toThrow(InvalidCallError);
  });
});

describe("TW18's fold review: an edit's plan names its whole reply; the plan is asked after the write gate", () => {
  const planOf = (w: Awaited<ReturnType<typeof world>>, request: PlanRequest) =>
    planPersonAct(w.deps, DANA, request, REVIEWED).plan as string;
  const reply = (gaps: string[] = []) => ({ ...prose(EXPERTISE, "the rewrite is in Rust"), gaps });

  test("an edit's plan hashes the answer, citations, gaps and conflicts; an edit whose gaps differ from the plan's is stale", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const sam = await askAndAnswer(w, SAM, EXPERTISE);
    const id = sam.answered.item_id as string;
    const plain = planOf(w, { act: "hold-edit", id, reply: reply() });
    const gapped = planOf(w, { act: "hold-edit", id, reply: reply(["the payments rewrite"]) });
    expect(plain).not.toBe(gapped);
    // The answer alone stands for a reply with no lists.
    expect(planOf(w, { act: "hold-edit", id, answer: reply().answer })).toBe(
      planOf(w, { act: "hold-edit", id, reply: { answer: reply().answer } }),
    );
    const stale = await editHeldAnswer(
      w.deps,
      DANA,
      id,
      { reply: reply(["the payments rewrite"]), model: MODEL },
      REVIEWED,
      render,
      { delegated: true, plan: plain },
    );
    expect(stale.outcome).toBe("denied");
    expect(stale.event.policy_id).toBe(DELEGATED_STALE_ID);
    const done = await editHeldAnswer(
      w.deps,
      DANA,
      id,
      { reply: reply(["the payments rewrite"]), model: MODEL },
      REVIEWED,
      render,
      { delegated: true, plan: gapped },
    );
    expect(done.outcome, done.message).toBe("edited");
  });

  test("an agent's edit or release with no plan that the write gate refuses gets the gate's rule, not the plan's", async () => {
    const w = await world();
    await markExpertise(w.deps);
    const sam = await askAndAnswer(w, SAM, EXPERTISE);
    const id = sam.answered.item_id as string;
    // Dana opts out of every write to her scope: the write gate refuses the record's next version.
    const opted = await w.plane.declareConsent(DANA, { scope: DANA.id }, REVIEWED);
    expect(opted.decision, opted.event.reason).toBe("allow");
    const edit = await editHeldAnswer(
      w.deps,
      DANA,
      id,
      { reply: reply(), model: MODEL },
      REVIEWED,
      render,
      { delegated: true },
    );
    expect(edit.outcome).toBe("denied");
    expect(edit.event.policy_id).toBe("engram/write/consent");
    const release = await releaseHeldAnswer(w.deps, DANA, id, REVIEWED, render, {
      delegated: true,
    });
    expect(release.outcome).toBe("denied");
    expect(release.event.policy_id).toBe("engram/write/consent");
  });
});

describe("TW18: erasure, and logs with no hold", () => {
  test("the marks table is registered, and offboarding the person or an asker leaves no row naming either", async () => {
    expect(PERSON_TABLES.map((t) => t.table)).toContain(REVIEW_MARK_TABLE);
    const w = await world();
    await markExpertise(w.deps);
    await markReviewFirst(w.deps, DANA, { asker: SAM.id }, MARKED);
    await markReviewFirst(w.deps, KIM, { asker: SAM.id }, MARKED);
    const rows = (who: string) =>
      Number(
        w.db
          .prepare(
            `SELECT count(*) AS n FROM ${REVIEW_MARK_TABLE} WHERE person = ? OR asker = ? OR set_by = ?`,
          )
          .get(who, who, who)?.n,
      );
    expect(rows(SAM.id)).toBe(2);
    const samGone = await offboard(w.deps, SAM, { person: SAM.id, roles: [] }, REVIEWED);
    expect(samGone.decision).toBe("allow");
    expect(rows(SAM.id)).toBe(0);
    expect(rows(DANA.id)).toBe(1);
    const danaGone = await offboard(w.deps, DANA, { person: DANA.id, roles: [] }, REVIEWED);
    expect(danaGone.decision).toBe("allow");
    expect(danaGone.erased.side_table_rows[REVIEW_MARK_TABLE]).toBe(1);
    expect(rows(DANA.id)).toBe(0);
    expect(rows(KIM.id)).toBe(0);
  });

  test("the approval queue, the answers and the log of a run with no hold are what they were, byte for byte", async () => {
    const golden = readFileSync(new URL("./answer-hold.golden.json", import.meta.url), "utf8");
    expect(await noHoldGolden()).toBe(golden);
  });
});
