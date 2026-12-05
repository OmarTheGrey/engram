// Card TW9's review fix pass, each finding as a test written before its fix:
// a re-answer and the grants of the earlier answer (1); an agent's held
// answer is a guess, never the person's own (2); two sessions answering at
// once (4); the script's employment question, keys and cautions (6); the
// share suggestion (7); one held answer per question and writer, and no
// budget that can hide an answer (8).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { SUGGESTED_KEYS } from "../../../src/twin/facets.ts";
import {
  answerInterview,
  INTERVIEW,
  interviewQuestion,
  readInterview,
  SHARE_DAYS,
} from "../../../src/twin/interview.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const AT = "2026-12-05T10:00:00.000Z";
const LATER = "2026-12-05T11:00:00.000Z";
const LATEST = "2026-12-05T12:00:00.000Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };

function twin(): { plane: Plane; newId: () => string } {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  return {
    plane: createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"),
      newId: () => ID(500_000 + ++n),
    }),
    newId: () => ID(++n),
  };
}

/** Dana answers `role` and grants it to Sam; the item as granted. */
async function granted(plane: Plane, newId: () => string): Promise<MemoryItem> {
  const a = await answerInterview(plane, DANA, {
    at: AT,
    question: "role",
    answer: "I own billing.",
    newId,
  });
  const id = a.item?.id as string;
  const g = await plane.changeGrants(
    DANA,
    id,
    { add: [{ to: SAM.id, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }] },
    AT,
  );
  expect(g.event.decision, g.event.reason).toBe("allow");
  return g.item as MemoryItem;
}

const samSees = async (plane: Plane, at: string) =>
  (await plane.read(SAM, { at })).items.map((i) => i.id);

describe("finding 1: a re-answer and the earlier answer's grants", () => {
  test("the same words write nothing, say unchanged, and leave the grant standing", async () => {
    const { plane, newId } = twin();
    const item = await granted(plane, newId);
    const writes = plane.events().filter((e) => e.op === "write").length;
    const a = await answerInterview(plane, DANA, {
      at: LATER,
      question: "role",
      answer: "  I own billing. ",
      newId,
    });
    expect(a.outcome).toBe("unchanged");
    expect(a.event).toBeNull();
    expect(a.message).toMatch(/^unchanged: .*nothing was written, and its grant stands$/);
    expect(plane.events().filter((e) => e.op === "write")).toHaveLength(writes);
    expect(await samSees(plane, LATER)).toEqual([item.id]);
  });

  test("other words say before how many read it and who, and after that their grants were not carried and why; the event's reason says so, naming no one", async () => {
    const { plane, newId } = twin();
    const item = await granted(plane, newId);
    const before = await readInterview(plane, DANA, { at: LATER });
    const role = before.state.questions.find((q) => q.id === "role");
    expect(role?.current).toMatchObject({ grants: 1, grantees: [SAM.id] });
    const a = await answerInterview(plane, DANA, {
      at: LATER,
      question: "role",
      answer: "I own billing and payouts.",
      newId,
    });
    expect(a.outcome).toBe("written");
    expect(a.dropped).toEqual({ grants: 1, grantees: [SAM.id] });
    expect(a.message).toMatch(/grant was not carried: a grant was consent to the old wording/);
    expect(a.event?.reason).toMatch(
      /this version does not carry the 1 live grant of version 2: a grant was consent to what the item said/,
    );
    expect(a.event?.reason).not.toContain(SAM.id);
    expect(a.event?.reason).not.toContain("payouts");
    expect(a.item?.grants).toEqual([]);
    expect(await samSees(plane, LATEST)).not.toContain(item.id);
  });
});

describe("finding 1, the plane's note: only the owner's rewrite dropping a live grant says so", () => {
  test("a rewrite dropping a grant that has expired, or keeping its grant, carries no note", async () => {
    const { plane, newId } = twin();
    const a = await answerInterview(plane, DANA, {
      at: AT,
      question: "team",
      answer: "Billing",
      newId,
    });
    const id = a.item?.id as string;
    const g = await plane.changeGrants(
      DANA,
      id,
      {
        add: [{ to: SAM.id, class: "semantic", mode: "read", expires: "2026-12-05T10:30:00.000Z" }],
      },
      AT,
    );
    expect(g.event.decision, g.event.reason).toBe("allow");
    const kept = await plane.write(
      DANA,
      { ...(g.item as MemoryItem), version: 3, valid_from: AT } as MemoryItem,
      AT,
    );
    expect(kept.event.decision, kept.event.reason).toBe("allow");
    expect(kept.event.reason).not.toMatch(/does not carry/);
    const late = await answerInterview(plane, DANA, {
      at: LATER,
      question: "team",
      answer: "Payments",
      newId,
    });
    expect(late.event?.decision).toBe("allow");
    expect(late.event?.reason).not.toMatch(/does not carry/);
    expect(late.dropped.grants).toBe(0);
  });
});

describe("finding 2: an agent's held answer is a guess", () => {
  test("is never the person's current or held answer, and the question is still unanswered", async () => {
    const { plane, newId } = twin();
    const guess = await answerInterview(plane, AGENT, {
      at: AT,
      question: "team",
      answer: "Payments",
      candidate: true,
      newId,
    });
    expect(guess.item?.status).toBe("candidate");
    const { state } = await readInterview(plane, DANA, { at: LATER });
    const team = state.questions.find((q) => q.id === "team");
    expect(team?.current).toBeNull();
    expect(team?.held).toBeNull();
    expect(team?.guesses).toMatchObject([{ item_id: guess.item?.id, status: "candidate" }]);
    expect(state.answered).toBe(0);
  });
});

describe("finding 4: two sessions answering at once", () => {
  test("the second answer, made on what it saw before the first was written, is refused as a conflict and nothing is lost", async () => {
    const { plane, newId } = twin();
    const first = await answerInterview(plane, DANA, {
      at: AT,
      question: "role",
      answer: "v1",
      newId,
    });
    const seen = { item_id: first.item?.id as string, version: 1 };
    const [a, b] = await Promise.all([
      answerInterview(plane, DANA, {
        at: LATER,
        question: "role",
        answer: "from one",
        seen,
        newId,
      }),
      answerInterview(plane, DANA, {
        at: LATER,
        question: "role",
        answer: "from two",
        seen,
        newId,
      }),
    ]);
    expect([a.outcome, b.outcome]).toEqual(["written", "conflict"]);
    expect(b.event).toBeNull();
    expect(b.message).toMatch(
      /changed in another session since you read the interview \(version 1 then, 2 now\)/,
    );
    const { state } = await readInterview(plane, DANA, { at: LATEST });
    expect(state.questions.find((q) => q.id === "role")?.current?.value).toBe("from one");
  });

  test("an answer made where none was seen is refused when another session answered meanwhile", async () => {
    const { plane, newId } = twin();
    await answerInterview(plane, DANA, { at: AT, question: "team", answer: "Billing", newId });
    const late = await answerInterview(plane, DANA, {
      at: LATER,
      question: "team",
      answer: "Payments",
      seen: null,
      newId,
    });
    expect(late.outcome).toBe("conflict");
    expect(late.message).toMatch(/was answered in another session/);
  });
});

describe("finding 6: the script", () => {
  test("asks for the employment facet, and files every answer under a key card TW6 suggests for its facet", () => {
    expect(interviewQuestion("title")).toMatchObject({ facet: "employment", key: "title" });
    for (const q of INTERVIEW.questions) expect(SUGGESTED_KEYS[q.facet], q.id).toContain(q.key);
  });

  test("tells the person to keep other people out of their answers", () => {
    expect(interviewQuestion("collaborators")?.hint).toMatch(/nothing personal about them/);
    expect(interviewQuestion("writing")?.hint).toMatch(/do not paste other people's messages/);
  });
});

describe("finding 7: the share suggestion", () => {
  test("names the first confirmed answer's item and facet, with an expiry the grant takes", async () => {
    const { plane, newId } = twin();
    const skills = await answerInterview(plane, DANA, {
      at: AT,
      question: "skills",
      answer: "TypeScript",
      newId,
    });
    expect(skills.state.share).toEqual({
      item_id: skills.item?.id,
      facet: "expertise",
      key: "work_skills",
      class: "semantic",
      expires: new Date(Date.parse(AT) + SHARE_DAYS * 86_400_000).toISOString(),
    });
  });
});

describe("finding 8: held answers and the budget", () => {
  test("a held re-answer replaces the held one beside a confirmed answer: one held answer per question and writer", async () => {
    const { plane, newId } = twin();
    const confirmed = await answerInterview(plane, DANA, {
      at: AT,
      question: "team",
      answer: "Billing",
      newId,
    });
    const one = await answerInterview(plane, DANA, {
      at: LATER,
      question: "team",
      answer: "Payments",
      candidate: true,
      newId,
    });
    const two = await answerInterview(plane, DANA, {
      at: LATEST,
      question: "team",
      answer: "Payouts",
      candidate: true,
      newId,
    });
    expect(one.item?.id).not.toBe(confirmed.item?.id);
    expect(two.item?.id).toBe(one.item?.id);
    expect(two.item?.version).toBe(2);
    const team = two.state.questions.find((q) => q.id === "team");
    expect(team?.current?.item_id).toBe(confirmed.item?.id);
    expect(team?.held?.value).toBe("Payouts");
  });

  test("a profile far over the profile's budget still shows every answer, so none is asked again", async () => {
    const { plane, newId } = twin();
    const role = await answerInterview(plane, DANA, {
      at: AT,
      question: "role",
      answer: "I own billing.",
      newId,
    });
    const filler = "x".repeat(1_990);
    for (let n = 0; n < 110; n++) {
      const w = await plane.write(
        DANA,
        {
          ...(role.item as MemoryItem),
          id: newId(),
          version: 1,
          content: { facet: "identity", key: `note-${n}`, value: filler },
          valid_from: LATER,
        } as MemoryItem,
        LATER,
      );
      expect(w.event.decision, w.event.reason).toBe("allow");
    }
    const { state } = await readInterview(plane, DANA, { at: LATEST });
    expect(state.questions.find((q) => q.id === "role")?.current?.item_id).toBe(role.item?.id);
    expect(state.knows.facts).toBe(111);
  });
});
