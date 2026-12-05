// Card TW9: the twin interview's script and rules (packages/core/src/twin/
// interview.ts). The script is data every surface asks from: each question
// under the word limit, filed under a facet and a key the record's check
// accepts. A typed answer is the person's words verbatim. answerInterview
// reads the person's profile and writes one fact through Plane.write, at the
// actor's source; a re-answer by the same kind of writer is a new version of
// the same item, and the person's answer never rewrites the twin's guess.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { checkProfileFact, FACETS, FACT_KEY } from "../../../src/twin/facets.ts";
import {
  answerInterview,
  INTERVIEW,
  interviewFact,
  interviewFinish,
  interviewQuestion,
  interviewStateOf,
  interviewWithin,
  QUESTION_WORDS_MAX,
  readInterview,
  replaceTarget,
} from "../../../src/twin/interview.ts";
import { twinProfile } from "../../../src/twin/profile.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const AT = "2026-12-05T10:00:00.000Z";
const LATER = "2026-12-05T11:00:00.000Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };

const q = (id: string) => {
  const found = interviewQuestion(id);
  if (found === undefined) throw new Error(`no question ${id}`);
  return found;
};

function twin(): { plane: Plane; newId: () => string } {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const newId = () => ID(++n);
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"),
    newId: () => ID(500_000 + ++n),
  });
  return { plane, newId };
}

describe("the interview script", () => {
  test("covers the card's eight topics in order, each with at least one question", () => {
    expect(INTERVIEW.topics.map((t) => t.title)).toEqual([
      "Who you are here",
      "What you know",
      "What you are working on",
      "Who you work with",
      "How you decide",
      "How you like to work",
      "What you will not do",
      "What people ask you",
    ]);
    for (const t of INTERVIEW.topics)
      expect(
        INTERVIEW.questions.some((x) => x.topic === t.id),
        t.id,
      ).toBe(true);
    // Questions follow their topics' order.
    const order = INTERVIEW.questions.map((x) =>
      INTERVIEW.topics.findIndex((t) => t.id === x.topic),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test("asks each question in under the word limit, with a hint and a why, filed under a valid facet and key", () => {
    const ids = new Set<string>();
    const slots = new Set<string>();
    for (const x of INTERVIEW.questions) {
      expect(x.question.split(/\s+/).length, x.id).toBeLessThanOrEqual(QUESTION_WORDS_MAX);
      expect(x.hint.length, x.id).toBeGreaterThan(0);
      expect(x.why.length, x.id).toBeGreaterThan(0);
      expect(FACETS).toContain(x.facet);
      expect(x.key, x.id).toMatch(FACT_KEY);
      expect(x.id, x.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(ids.has(x.id), x.id).toBe(false);
      ids.add(x.id);
      // No two questions file under the same facet and key.
      expect(slots.has(`${x.facet}/${x.key}`), x.id).toBe(false);
      slots.add(`${x.facet}/${x.key}`);
      expect(checkProfileFact({ facet: x.facet, key: x.key, value: "x" }).ok, x.id).toBe(true);
    }
  });

  test("includes the questions people ask and the usual answer, and what the twin must not decide alone", () => {
    expect(q("asked").facet).toBe("expertise");
    expect(q("asked").question).toMatch(/usual answer/);
    expect(q("never").facet).toBe("boundaries");
  });
});

describe("interviewFact: the person's words verbatim", () => {
  test("trims a one-line answer and keeps its words", () => {
    expect(interviewFact(q("role"), "  Staff engineer, I own billing.  ")).toEqual({
      kind: "fact",
      fact: { facet: "identity", key: "role", value: "Staff engineer, I own billing." },
    });
  });

  test("splits a list answer on lines, trims each and drops blank lines", () => {
    expect(interviewFact(q("skills"), " TypeScript \r\n\n  Postgres, mostly ")).toEqual({
      kind: "fact",
      fact: { facet: "expertise", key: "work_skills", value: ["TypeScript", "Postgres, mostly"] },
    });
    expect(interviewFact(q("skills"), ["a", " b ", ""])).toMatchObject({
      fact: { value: ["a", "b"] },
    });
  });

  test("is a skip when nothing was typed", () => {
    for (const typed of ["", "   ", "\n\n", [], [" ", ""]] as const) {
      expect(interviewFact(q("role"), typed).kind).toBe("skip");
      expect(interviewFact(q("skills"), typed).kind).toBe("skip");
    }
  });

  test("is invalid, with the check's problem, when the record's check refuses it", () => {
    const long = interviewFact(q("role"), "x".repeat(2_001));
    expect(long).toMatchObject({ kind: "invalid" });
    const many = interviewFact(
      q("skills"),
      Array.from({ length: 51 }, (_, i) => `s${i}`),
    );
    expect(many).toMatchObject({ kind: "invalid" });
  });
});

describe("answerInterview and readInterview", () => {
  test("writes the person's typed answer as a user-sourced, active fact in their own scope, confirmed in the profile", async () => {
    const { plane, newId } = twin();
    const r = await answerInterview(plane, DANA, {
      at: AT,
      question: "role",
      answer: "I own billing.",
      newId,
    });
    expect(r.event?.decision, r.event?.reason).toBe("allow");
    expect(r.item?.provenance.kind).toBe("user");
    expect(r.item?.status).toBe("active");
    expect(r.item?.scope).toBe("person:dana");
    expect(r.item?.content).toEqual({ facet: "identity", key: "role", value: "I own billing." });
    expect(r.replaced).toBeNull();
    expect(r.state.answered).toBe(1);
    expect(r.state.knows).toMatchObject({ facts: 1, facets: 1 });
    expect(r.state.finish).toBe(interviewFinish(r.state.knows));
    const profile = await twinProfile(plane, DANA, DANA.id, { at: LATER });
    expect(profile.facets.identity.confirmed.map((e) => e.key)).toEqual(["role"]);
  });

  test("a re-answer by the person is a new version of the same item; the state counts it once", async () => {
    const { plane, newId } = twin();
    const one = await answerInterview(plane, DANA, {
      at: AT,
      question: "role",
      answer: "a",
      newId,
    });
    const two = await answerInterview(plane, DANA, {
      at: LATER,
      question: "role",
      answer: "b",
      newId,
    });
    expect(two.event?.decision, two.event?.reason).toBe("allow");
    expect(two.item?.id).toBe(one.item?.id);
    expect(two.item?.version).toBe(2);
    expect(two.replaced).toEqual({ item_id: one.item?.id, version: 1 });
    expect(two.state.knows.facts).toBe(1);
    const read = await readInterview(plane, DANA, { at: LATER });
    expect(read.state.questions.find((x) => x.id === "role")?.current?.value).toBe("b");
  });

  test("an agent's answer is the twin's guess; the person's answer never rewrites it, and is a new item", async () => {
    const { plane, newId } = twin();
    const guess = await answerInterview(plane, AGENT, {
      at: AT,
      question: "team",
      answer: "Payments",
      newId,
    });
    expect(guess.item?.provenance.kind).toBe("model");
    expect(guess.state.questions.find((x) => x.id === "team")?.current).toBeNull();
    expect(guess.state.questions.find((x) => x.id === "team")?.guesses).toHaveLength(1);
    const again = await answerInterview(plane, AGENT, {
      at: LATER,
      question: "team",
      answer: "Billing",
      newId,
    });
    expect(again.item?.id).toBe(guess.item?.id);
    expect(again.item?.version).toBe(2);
    const own = await answerInterview(plane, DANA, {
      at: LATER,
      question: "team",
      answer: "Billing",
      newId,
    });
    expect(own.item?.id).not.toBe(guess.item?.id);
    expect(own.item?.provenance.kind).toBe("user");
    const read = await readInterview(plane, DANA, { at: LATER });
    const team = read.state.questions.find((x) => x.id === "team");
    expect(team?.current?.standing).toBe("confirmed");
    expect(team?.guesses.map((g) => g.item_id)).toEqual([guess.item?.id]);
  });

  test("holds the answer as a candidate when asked, waiting for the person; a held re-answer replaces the held one", async () => {
    const { plane, newId } = twin();
    const held = await answerInterview(plane, DANA, {
      at: AT,
      question: "skills",
      answer: "TypeScript",
      candidate: true,
      newId,
    });
    expect(held.item?.status).toBe("candidate");
    expect(held.state.knows.facts).toBe(0);
    const read = await readInterview(plane, DANA, { at: LATER });
    expect(read.state.questions.find((x) => x.id === "skills")?.current?.standing).toBe("waiting");
    expect(read.state.answered).toBe(1);
    const again = await answerInterview(plane, DANA, {
      at: LATER,
      question: "skills",
      answer: "TypeScript\nPostgres",
      candidate: true,
      newId,
    });
    expect(again.item?.id).toBe(held.item?.id);
    expect(again.item?.version).toBe(2);
    // An active answer does not rewrite the held one: it is a new item.
    const active = await answerInterview(plane, DANA, {
      at: LATER,
      question: "skills",
      answer: "Go",
      newId,
    });
    expect(active.item?.id).not.toBe(held.item?.id);
  });

  test("refuses an actor that is no person, an unknown question, an empty answer and a bad time before the log is touched", async () => {
    const { plane, newId } = twin();
    const role: Actor = {
      id: "role:lead",
      level: "role",
      memberships: ["role:lead"],
      source: "user",
    };
    const calls = [
      () => answerInterview(plane, role, { at: AT, question: "role", answer: "x", newId }),
      () => answerInterview(plane, DANA, { at: AT, question: "nope", answer: "x", newId }),
      () => answerInterview(plane, DANA, { at: AT, question: "role", answer: "  ", newId }),
      () => answerInterview(plane, DANA, { at: "yesterday", question: "role", answer: "x", newId }),
      () => readInterview(plane, role, { at: AT }),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow(InvalidCallError);
    expect(plane.events()).toHaveLength(0);
  });
});

describe("replaceTarget and interviewFinish", () => {
  test("names only the writer's own kind and status of answer in the person's scope", async () => {
    const { plane, newId } = twin();
    await answerInterview(plane, DANA, { at: AT, question: "role", answer: "a", newId });
    const { state } = await readInterview(plane, DANA, { at: LATER });
    const role = state.questions.find((x) => x.id === "role");
    if (role === undefined) throw new Error("no role");
    expect(replaceTarget(role, "user", "active", DANA.id)).not.toBeNull();
    expect(replaceTarget(role, "user", "candidate", DANA.id)).toBeNull();
    expect(replaceTarget(role, "import", "active", DANA.id)).toBeNull();
    expect(replaceTarget(role, "model", "active", DANA.id)).toBeNull();
    expect(replaceTarget(role, "user", "active", "person:sam")).toBeNull();
  });

  test("says what the twin knows and that nothing is shared", () => {
    expect(interviewFinish({ facts: 5, facets: 4 })).toBe(
      "your twin now knows 5 things about you in 4 facets; nothing is shared until you grant it",
    );
    expect(interviewFinish({ facts: 1, facets: 1 })).toBe(
      "your twin now knows 1 thing about you in 1 facet; nothing is shared until you grant it",
    );
  });

  test("interviewStateOf an empty read answers nothing and knows nothing", async () => {
    const { plane } = twin();
    const read = await plane.read(DANA, { at: AT, within: interviewWithin(DANA.id) });
    const state = interviewStateOf(read, DANA.id);
    expect(state.answered).toBe(0);
    expect(state.total).toBe(INTERVIEW.questions.length);
    expect(state.knows.facts).toBe(0);
    expect(state.questions.every((x) => x.current === null && x.guesses.length === 0)).toBe(true);
  });
});
