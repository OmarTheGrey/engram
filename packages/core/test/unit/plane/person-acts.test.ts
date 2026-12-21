// Card TW62 (ADR 0071): every person-only act an agent completes for its
// person under delegated authority, on the plane. Each act names the plan
// the plane words for its subject as it stands; one with none or a stale one
// is refused; an allowed one's events end with the clause that names it the
// agent's act for its person; each is one notice to the person until it is
// marked seen, by the person or the agent; the person's own act names no
// plan, carries no clause and raises no notice, byte for byte as before; the
// content actor is refused by its source as before. Real Plane over the fake
// adapter, under the twin profile.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { allEvents, appendEvent, withReasonTail } from "../../../src/events.ts";
import { BATCH_DELEGATED_ID } from "../../../src/plane/approvals.ts";
import { listNotices } from "../../../src/plane/notices.ts";
import type { KeyLookup } from "../../../src/plane/person-acts.ts";
import { createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import {
  actOfPlan,
  clause,
  clauseIn,
  DELEGATED_PLAN_ID,
  DELEGATED_STALE_ID,
  IMPORT_PERSON_ID,
  KEY_MINTED_ID,
  KEY_OWNER_ID,
  KEY_UNKNOWN_ID,
  NOTICE_OWN_KEY_ID,
  NOTICE_SEEN_ID,
  NOTICE_UNKNOWN_ID,
  planRefusal,
  plans,
  withoutClause,
} from "../../../src/policy/person-acts.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { fresh, id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const PERSON = "person:dana";
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const agent: Actor = { ...dana, source: "model" };
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const T0 = "2026-12-01T09:00:00Z";
const T1 = "2026-12-01T10:00:00Z";
const T2 = "2026-12-01T11:00:00Z";

function own(n: number): MemoryItem {
  return {
    id: id(n),
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: `Dana's note ${n}.`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: PERSON },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

describe("the rules of a person act (policy/person-acts.ts)", () => {
  test("a clause is read back from the end of a reason, and only there", () => {
    const plan = 'release withhold x of person:dana, set at seq 3 "quoted"';
    const reason = `released it${clause(PERSON, plan, "elicitation")}`;
    expect(clauseIn(reason)).toMatchObject({ person: PERSON, plan, asked: true });
    expect(withoutClause(reason)).toBe("released it");
    expect(clauseIn(`${reason}; and more`)).toBeNull();
    expect(clauseIn("no clause here")).toBeNull();
    expect(actOfPlan(plan)).toBe("withhold-release");
    expect(actOfPlan("something else")).toBeUndefined();
  });

  test("a plan is required under delegation, and must be the one core words now", () => {
    expect(planRefusal(PERSON, undefined, "p")?.policy_id).toBe(DELEGATED_PLAN_ID);
    expect(planRefusal(PERSON, "  ", "p")?.policy_id).toBe(DELEGATED_PLAN_ID);
    expect(planRefusal(PERSON, "a\nb", "a\nb")?.policy_id).toBe(DELEGATED_PLAN_ID);
    expect(planRefusal(PERSON, "q", "p")?.policy_id).toBe(DELEGATED_STALE_ID);
    expect(planRefusal(PERSON, "p", "p")).toBeNull();
    const form = (p: string) => p.startsWith("import ");
    expect(planRefusal(PERSON, "import 1 row", null, form)).toBeNull();
    expect(planRefusal(PERSON, "key", null, form)?.policy_id).toBe(DELEGATED_STALE_ID);
  });
});

// Card GV31's third fix pass: under the server's responses.noninterference a
// plan names its row by id alone (PlaneDeps.planSeqs false), so an agent's
// plan carries no position of the log; the decisions are the same.
describe("plans without the seq that set their row (card GV31)", () => {
  test("each row's plan drops its seq clause, the act is allowed on it, and a plan with the clause is stale", async () => {
    const env = fresh(TWIN);
    const plane = createPlane({ ...env.deps, planSeqs: false });
    const declared = await plane.declareConsent(dana, { scope: PERSON, topic: "salary" }, T0);
    await plane.write(dana, own(1), T0);
    const held = await plane.withhold(dana, { item_id: id(1) }, T0);
    await plane.pause(dana, T0);
    const optOut = declared.opt_out?.id as string;
    const row = held.withhold?.id as string;
    const planOf = async (act: Parameters<typeof plane.planPersonAct>[1]) =>
      (await plane.planPersonAct(dana, act, T1)).plan as string;
    const withdraw = await planOf({ act: "consent-withdraw", id: optOut });
    const release = await planOf({ act: "withhold-release", id: row });
    const resume = await planOf({ act: "withhold-resume" });
    expect(withdraw).toBe(`withdraw opt-out ${optOut} of ${PERSON}`);
    expect(release).toBe(`release withhold ${row} of ${PERSON}`);
    expect(resume).toMatch(/^resume the twin of person:dana: lift pause \S+$/);
    for (const p of [withdraw, release, resume]) expect(p).not.toMatch(/at seq/);
    // The same row's plan as a log without the option words it is stale here.
    const seqd = (await env.plane.planPersonAct(dana, { act: "withhold-release", id: row }, T1))
      .plan as string;
    expect(seqd).toMatch(/, set at seq \d+$/);
    const stale = await plane.release(dana, row, T1, { delegated: true, plan: seqd });
    expect(stale.event.policy_id).toBe(DELEGATED_STALE_ID);
    // It quotes the plan sent (the agent's own input) and names the plan as it stands, without a seq.
    expect(stale.event.reason).toContain(`which is now "${release}"`);
    // On the plane's own words each act is allowed, and its record names no seq.
    const w = await plane.withdrawConsent(dana, optOut, T1, { delegated: true, plan: withdraw });
    expect(w.decision).toBe("allow");
    const r = await plane.release(dana, row, T1, { delegated: true, plan: release });
    expect(r.decision).toBe("allow");
    const u = await plane.resume(dana, T1, { delegated: true, plan: resume });
    expect(u.decision).toBe("allow");
    for (const e of [w.event, r.event, u.event]) expect(e.reason).not.toMatch(/at seq/);
  });
});

describe("card TW62 on the plane", () => {
  test("withdrawing an opt-out and releasing a withhold for the person: planned, named, a notice until seen", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const declared = await plane.declareConsent(dana, { scope: PERSON, topic: "salary" }, T0);
    await plane.write(dana, own(1), T0);
    const held = await plane.withhold(dana, { item_id: id(1) }, T0);
    const optOut = declared.opt_out?.id as string;
    const row = held.withhold?.id as string;

    // No plan, a stale plan: refused, nothing lifted.
    const none = await plane.withdrawConsent(dana, optOut, T1, { delegated: true });
    expect(none.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const stale = await plane.release(dana, row, T1, { delegated: true, plan: "release it" });
    expect(stale.event.policy_id).toBe(DELEGATED_STALE_ID);
    expect((await plane.consent(dana, PERSON, T1)).declared).toHaveLength(1);

    // The content actor is refused by its source, plan or none.
    const byModel = await plane.withdrawConsent(agent, optOut, T1, {
      delegated: true,
      plan: "x",
    });
    expect(byModel.event.policy_id).toBe("engram/consent/owner");

    // On the plan the plane words: done, named as the agent's act.
    const withdrawPlan = (
      await plane.planPersonAct(dana, { act: "consent-withdraw", id: optOut }, T1)
    ).plan as string;
    const releasePlan = (await plane.planPersonAct(dana, { act: "withhold-release", id: row }, T1))
      .plan as string;
    const w = await plane.withdrawConsent(dana, optOut, T1, {
      delegated: true,
      plan: withdrawPlan,
    });
    expect(w.decision).toBe("allow");
    expect(w.event.reason.endsWith(clause(PERSON, withdrawPlan))).toBe(true);
    const r = await plane.release(dana, row, T1, {
      delegated: true,
      plan: releasePlan,
      asked: "elicitation",
    });
    expect(r.decision).toBe("allow");
    expect(clauseIn(r.event.reason)).toMatchObject({ plan: releasePlan, asked: true });

    // Two notices, the person's to see; nobody else is answered.
    const listed = await plane.notices(dana, T2);
    expect(listed.notices.map((n) => [n.act, n.plan])).toEqual([
      ["consent-withdraw", withdrawPlan],
      ["withhold-release", releasePlan],
    ]);
    expect((await plane.notices(agent, T2)).notices).toHaveLength(2);
    expect(await plane.notices(sam, T2)).toMatchObject({ answered: true, notices: [] });

    // Marked seen by the agent, on its plan; the seen mark raises no notice.
    const first = listed.notices[0]?.id as string;
    const unplanned = await plane.seeNotice(dana, first, T2, { delegated: true });
    expect(unplanned.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const seen = await plane.seeNotice(dana, first, T2, {
      delegated: true,
      plan: plans.noticeSeen(first),
    });
    expect([seen.decision, seen.event.policy_id]).toEqual(["allow", NOTICE_SEEN_ID]);
    // Card TW62's review, finding 3: an agent's mark keeps the notice listed, marked as its.
    expect(
      (await plane.notices(dana, T2)).notices.map((n) => [n.act, n.seen_by_agent !== null]),
    ).toEqual([
      ["consent-withdraw", true],
      ["withhold-release", false],
    ]);
    // By the person, with no plan; then nothing is left, and a second mark is unknown.
    expect((await plane.seeNotice(dana, first, T2)).decision).toBe("allow");
    const second = (await plane.notices(dana, T2)).notices[0]?.id as string;
    expect((await plane.seeNotice(dana, second, T2)).decision).toBe("allow");
    expect((await plane.notices(dana, T2)).notices).toEqual([]);
    expect((await plane.seeNotice(dana, second, T2)).event.policy_id).toBe(NOTICE_UNKNOWN_ID);
    expect((await plane.seeNotice(sam, second, T2)).event.policy_id).toBe(NOTICE_UNKNOWN_ID);
    expect((await plane.seeNotice(agent, second, T2)).event.policy_id).toBe(NOTICE_UNKNOWN_ID);
  });

  test("the person's own act names no plan, carries no clause and raises no notice", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const declared = await plane.declareConsent(dana, { scope: PERSON, topic: "salary" }, T0);
    await plane.pause(dana, T0);
    const w = await plane.withdrawConsent(dana, declared.opt_out?.id as string, T1, {
      plan: "ignored on the person's own act",
    });
    const r = await plane.resume(dana, T1);
    expect([w.decision, r.decision]).toEqual(["allow", "allow"]);
    for (const e of [w.event, r.event]) expect(clauseIn(e.reason)).toBeNull();
    expect((await plane.notices(dana, T2)).notices).toEqual([]);
  });

  test("an agent declaration of every write is folded into the notices, and its seen mark is consent's", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const declared = await plane.declareConsent(
      dana,
      { scope: PERSON, until: "2026-12-20T00:00:00Z" },
      T0,
      { delegated: true },
    );
    const optOut = declared.opt_out?.id as string;
    const listed = await plane.notices(dana, T1);
    expect(listed.notices.map((n) => [n.id, n.act])).toEqual([[optOut, "consent-declare"]]);
    const plan = (await plane.planPersonAct(dana, { act: "notice-seen", id: optOut }, T1))
      .plan as string;
    const row = declared.opt_out as NonNullable<typeof declared.opt_out>;
    expect(plan).toBe(plans.consentSeen(row));
    const seen = await plane.seeNotice(dana, optOut, T1, { delegated: true, plan });
    expect([seen.decision, seen.event.policy_id]).toEqual(["allow", "engram/consent/seen"]);
    // Card TW62's review, finding 3: listed as seen by the agent until the person's own mark.
    expect((await plane.notices(dana, T1)).notices.map((n) => n.seen_by_agent !== null)).toEqual([
      true,
    ]);
    await plane.seeNotice(dana, optOut, T1);
    expect((await plane.notices(dana, T1)).notices).toEqual([]);
  });

  test("an import as the person: import:<person> at import, a candidate with no grants, one notice for its rows", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const plan = plans.import(PERSON, 2, "the list sha256:0");
    const row = (n: number) => ({
      ...own(n),
      status: "active",
      grants: [{ to: "person:sam", mode: "read", expires: "2026-12-31T00:00:00Z" }],
    });
    const unplanned = await plane.importAsPerson(dana, row(10), T1, { delegated: true });
    expect(unplanned.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const wrong = await plane.importAsPerson(dana, row(10), T1, {
      delegated: true,
      plan: plans.import("person:sam", 2, "the list sha256:0"),
    });
    expect(wrong.event.policy_id).toBe(DELEGATED_STALE_ID);
    for (const n of [10, 11]) {
      const w = await plane.importAsPerson(dana, row(n), T1, { delegated: true, plan });
      expect(w.event.decision, w.event.reason).toBe("allow");
      expect(w.event.actor).toBe("import:person:dana");
      expect(w.event.item?.provenance.kind).toBe("import");
      expect(w.event.item?.status).toBe("candidate");
      expect(w.event.item?.grants).toEqual([]);
      expect(w.event.item?.owner).toBe(PERSON);
      expect(clauseIn(w.event.reason)?.plan).toBe(plan);
    }
    // The content actor's import as the person stays the model's.
    const model = await plane.importAsPerson(agent, row(12), T1);
    expect(model.event.item?.provenance.kind).toBe("model");
    // Card TW62's review: only a person in their own person context imports as themself;
    // an import actor's own call (its model key) and a person outside it are refused.
    const importActor = { ...dana, id: "import:person:dana", source: "model" as const };
    const outside = { ...dana, memberships: ["team:platform"] };
    for (const who of [importActor, outside]) {
      const r = await plane.importAsPerson(who, row(13), T1);
      expect([r.event.decision, r.event.policy_id]).toEqual(["deny", IMPORT_PERSON_ID]);
      expect(r.event.actor).toBe(who.id);
    }
    const listed = listNotices(env.deps, dana, T2);
    expect(listed.notices.map((n) => [n.act, n.events])).toEqual([["import", 2]]);
  });

  test("a key that outranks the agent is recorded, by the person or the agent for them, never for another", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const key = {
      id: "egk_0001",
      actor: "import:person:dana",
      source: "import" as const,
      expires: "2027-01-01T00:00:00Z",
    };
    const plan = plans.key(key.actor, key.source, key.expires);
    // Card TW62's review, finding 7: a key no key file holds as described is refused.
    const file: KeyLookup = (id) =>
      id === key.id
        ? { actor: key.actor, source: key.source, expires: key.expires, minted: plan }
        : undefined;
    const noFile = await plane.recordKey(dana, key, T1, { delegated: true, plan });
    expect(noFile.event.policy_id).toBe(KEY_UNKNOWN_ID);
    const other = await plane.recordKey(
      dana,
      { ...key, id: "egk_0002" },
      T1,
      { delegated: true, plan },
      file,
    );
    expect(other.event.policy_id).toBe(KEY_UNKNOWN_ID);
    const wrongEnd = await plane.recordKey(
      dana,
      { ...key, expires: "2027-02-01T00:00:00Z" },
      T1,
      { delegated: true, plan },
      file,
    );
    expect(wrongEnd.event.policy_id).toBe(KEY_UNKNOWN_ID);
    const unmarked: KeyLookup = (id) => {
      const k = file(id);
      return k === undefined ? undefined : { ...k, minted: undefined };
    };
    const notMinted = await plane.recordKey(dana, key, T1, { delegated: true, plan }, unmarked);
    expect(notMinted.event.policy_id).toBe(KEY_UNKNOWN_ID);
    const none = await plane.recordKey(dana, key, T1, { delegated: true }, (id) =>
      id === key.id ? { actor: key.actor, source: key.source, expires: key.expires } : undefined,
    );
    expect(none.event.policy_id).toBe(DELEGATED_PLAN_ID);
    const done = await plane.recordKey(dana, key, T1, { delegated: true, plan }, file);
    expect([done.decision, done.event.policy_id]).toEqual(["allow", KEY_MINTED_ID]);
    expect(done.event.reason).not.toMatch(/egk_0001_/);
    expect(clauseIn(done.event.reason)?.plan).toBe(plan);
    expect((await plane.recordKey(sam, key, T1, {}, file)).event.policy_id).toBe(KEY_OWNER_ID);
    expect((await plane.recordKey(agent, key, T1, {}, file)).event.policy_id).toBe(KEY_OWNER_ID);
    expect((await plane.notices(dana, T2)).notices.map((n) => n.act)).toEqual(["key"]);
  });

  test("the plan of a subject that is not the actor's is none, alike for another's and for none", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const declared = await plane.declareConsent(dana, { scope: PERSON, topic: "salary" }, T0);
    const optOut = declared.opt_out?.id as string;
    const theirs = await plane.planPersonAct(sam, { act: "consent-withdraw", id: optOut }, T1);
    const nobody = await plane.planPersonAct(sam, { act: "consent-withdraw", id: id(4242) }, T1);
    expect(theirs.plan).toBeNull();
    expect(theirs.reason.replace(optOut, "<id>")).toBe(nobody.reason.replace(id(4242), "<id>"));
    expect(allEvents(env.db).filter((e) => e.actor === sam.id)).toEqual([]);
  });

  test("card TW24's notice of an agent's batch act is one notice, marked seen like the rest", async () => {
    const env = fresh(TWIN);
    const event = appendEvent(env.db, {
      ts: T1,
      actor: PERSON,
      schema_version: 1,
      id: id(777),
      op: "gate",
      item_id: null,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: `a notice to ${PERSON}: your agent, under your delegated authority, accepted 2 of the 2 row(s) of batch {}`,
      policy_id: BATCH_DELEGATED_ID,
    });
    const listed = await env.plane.notices(dana, T2);
    expect(listed.notices.map((n) => [n.id, n.act, n.plan])).toEqual([
      [event.id, "approval-batch", null],
    ]);
    expect((await env.plane.notices(sam, T2)).notices).toEqual([]);
    const seen = await env.plane.seeNotice(dana, event.id, T2, {
      delegated: true,
      plan: plans.noticeSeen(event.id),
    });
    expect(seen.decision).toBe("allow");
    expect(
      (await env.plane.notices(dana, T2)).notices.map((n) => n.seen_by_agent !== null),
    ).toEqual([true]);
    expect((await env.plane.seeNotice(dana, event.id, T2)).decision).toBe("allow");
    expect((await env.plane.notices(dana, T2)).notices).toEqual([]);
  });

  test("card TW62's review, finding 1: a minted key's acts carry its plan and gather on its notice, which the key may not mark seen", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    const mint = plans.key(PERSON, "user", "2027-01-01T00:00:00Z");
    // A request made with the key, as the served app runs it.
    const written = await withReasonTail(clause(PERSON, mint), () =>
      plane.write(dana, own(30), T1),
    );
    expect(written.event.decision).toBe("allow");
    expect(clauseIn(written.event.reason)?.plan).toBe(mint);
    // A refusal is not tailed, and a person act's own clause is kept.
    const listed = await plane.notices(dana, T2);
    const keyNotice = listed.notices.find((n) => n.plan === mint);
    expect(keyNotice?.act).toBe("key");
    const byKey = await withReasonTail(clause(PERSON, mint), () =>
      plane.seeNotice(dana, keyNotice?.id as string, T2, {
        delegated: true,
        plan: plans.noticeSeen(keyNotice?.id as string),
        viaKey: mint,
      }),
    );
    expect([byKey.decision, byKey.event.policy_id]).toEqual(["deny", NOTICE_OWN_KEY_ID]);
    expect((await plane.notices(dana, T2)).notices.map((n) => n.plan)).toContain(mint);
    // The person's own mark ends it.
    expect((await plane.seeNotice(dana, keyNotice?.id as string, T2)).decision).toBe("allow");
    expect((await plane.notices(dana, T2)).notices).toEqual([]);
  });

  test("card TW62's review, finding 3: a notice an agent marked seen stays listed as such until the person's own mark", async () => {
    const env = fresh(TWIN);
    const { plane } = env;
    await plane.pause(dana, T0);
    const plan = (await plane.planPersonAct(dana, { act: "withhold-resume" }, T1)).plan as string;
    await plane.resume(dana, T1, { delegated: true, plan });
    const [notice] = (await plane.notices(dana, T1)).notices;
    const id = notice?.id as string;
    const byAgent = await plane.seeNotice(dana, id, T1, {
      delegated: true,
      plan: plans.noticeSeen(id),
    });
    expect(byAgent.decision).toBe("allow");
    const after = (await plane.notices(dana, T2)).notices;
    expect(after.map((n) => [n.id, n.seen_by_agent?.event_id])).toEqual([[id, byAgent.event.id]]);
    // A second mark by an agent adds nothing; the person's own ends it.
    const again = await plane.seeNotice(dana, id, T2, {
      delegated: true,
      plan: plans.noticeSeen(id),
    });
    expect(again.decision).toBe("deny");
    expect((await plane.seeNotice(dana, id, T2)).decision).toBe("allow");
    expect((await plane.notices(dana, T2)).notices).toEqual([]);
    // An agent declaration's notice marked seen by an agent stays too.
    const declared = await plane.declareConsent(
      dana,
      { scope: PERSON, source: "document", until: "2026-12-20T00:00:00Z" },
      T1,
      { delegated: true },
    );
    const optOut = declared.opt_out?.id as string;
    const seenPlan = (await plane.planPersonAct(dana, { act: "consent-seen", id: optOut }, T1))
      .plan as string;
    await plane.seeConsent(dana, optOut, T1, { delegated: true, plan: seenPlan });
    const listed = (await plane.notices(dana, T2)).notices.find((n) => n.id === optOut);
    expect(listed?.seen_by_agent).not.toBeNull();
    await plane.seeConsent(dana, optOut, T2);
    expect((await plane.notices(dana, T2)).notices.find((n) => n.id === optOut)).toBeUndefined();
  });

  test("card TW62's review, finding 4: a surface's claim that the client asked is worded as its claim", () => {
    const claimed = `done${clause(PERSON, "release withhold w of person:dana, set at seq 1", "claimed")}`;
    const parsed = clauseIn(claimed);
    expect(parsed).toMatchObject({ asked: false, claimed: true });
    expect(claimed).toContain("which the calling surface says the person accepted");
  });
});
