// Card TW9: @engram/view's interview words, shared by `engram twin interview`,
// the terminal interface's interview screen and the inspector's interview
// panel. They word and group what POST /twin/interview answered and decide
// nothing: what is answered, the standings and the finish line are the
// state's.
import type { InterviewState } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  answeredLine,
  answerHow,
  answerLine,
  currentLine,
  interviewByFacet,
  interviewProgress,
  interviewSummaryLines,
  toAsk,
  topicOf,
} from "../src/interview.ts";

const question = (
  id: string,
  facet: InterviewState["questions"][number]["facet"],
  answer: "one" | "list",
  current: InterviewState["questions"][number]["current"] = null,
) => ({
  id,
  topic: id === "role" ? "here" : "know",
  question: `the ${id} question?`,
  hint: "a hint",
  why: "a why",
  facet,
  key: id,
  answer,
  words: 20,
  current,
  held: current?.standing === "waiting" ? current : null,
  guesses: [],
});

function state(): InterviewState {
  const answer = (value: string | string[], standing: "confirmed" | "waiting") => ({
    item_id: `id-${standing}`,
    version: 1,
    scope: "person:dana",
    kind: "user" as const,
    standing,
    value,
    valid_from: "2026-12-05T10:00:00.000Z",
    grants: 0,
    grantees: [],
  });
  return {
    person: "person:dana",
    script: { id: "engram.twin.interview.work", version: 1 },
    topics: [
      { id: "here", title: "Who you are here" },
      { id: "know", title: "What you know" },
    ],
    questions: [
      question("role", "identity", "one", answer("I own billing.", "confirmed")),
      question("skills", "expertise", "list", answer(["TypeScript", "Postgres"], "waiting")),
      question("team", "identity", "one"),
    ],
    answered: 2,
    total: 3,
    knows: {
      facts: 1,
      facets: 1,
      by_facet: {
        identity: 1,
        expertise: 0,
        projects: 0,
        people: 0,
        decisions: 0,
        preferences: 0,
        tone: 0,
        boundaries: 0,
        employment: 0,
      },
    },
    finish:
      "your twin now knows 1 thing about you in 1 facet; nothing is shared until you grant it",
    share: {
      item_id: "id-confirmed",
      facet: "identity",
      key: "role",
      class: "semantic",
      expires: "2027-03-05T10:00:00.000Z",
    },
    read_id: "read-1",
    at: "2026-12-05T10:00:00.000Z",
  };
}

describe("the interview's words", () => {
  it("asks the unanswered questions, or all of them again", () => {
    expect(toAsk(state()).map((q) => q.id)).toEqual(["team"]);
    expect(toAsk(state(), true).map((q) => q.id)).toEqual(["role", "skills", "team"]);
  });

  it("says how to answer, what is held and how far the interview is", () => {
    const [role, skills, team] = state().questions;
    if (role === undefined || skills === undefined || team === undefined) throw new Error("state");
    expect(answerHow(skills)).toMatch(/one per line/);
    expect(answerHow(role)).toBe("about 20 words");
    expect(currentLine(role)).toBe("confirmed: I own billing.");
    expect(currentLine(skills)).toBe("waiting for you to accept: TypeScript; Postgres");
    expect(currentLine(team)).toBe("no answer yet");
    expect(
      currentLine({
        ...team,
        guesses: [{ item_id: "g", version: 1, kind: "model", status: "active", value: "Payments" }],
      }),
    ).toMatch(/the twin guesses "Payments", until you answer/);
    expect(interviewProgress(state())).toBe("2 of 3 answered; your twin knows 1 thing in 1 facet");
    expect(topicOf(state(), role)).toBe("Who you are here");
    expect(answerLine(["a ", " b"])).toBe("a; b");
  });

  it("groups the answers by facet in the profile's order and ends with the state's finish line", () => {
    expect(interviewByFacet(state()).map((f) => f.facet)).toEqual(["identity", "expertise"]);
    const lines = interviewSummaryLines(state());
    expect(lines).toContain("identity");
    expect(lines).toContain("  role: I own billing.");
    expect(lines).toContain("  skills: TypeScript; Postgres  (waiting)");
    expect(lines.at(-2)).toBe(state().finish);
    expect(lines.at(-1)).toBe(
      "share your identity.role with a colleague: engram grants id-confirmed --add person:<colleague>,class=semantic,mode=read,expires=2027-03-05T10:00:00.000Z (put their person id in place of <colleague>); nothing is shared until you do",
    );
  });

  it("says who reads an answer before it is answered again, and what an answer did after", () => {
    const [role] = state().questions;
    if (role === undefined || role.current === null) throw new Error("state");
    const granted = {
      ...role,
      current: { ...role.current, grants: 2, grantees: ["person:lee", "person:sam"] },
    };
    expect(currentLine(granted)).toBe(
      "confirmed: I own billing.; read by 2 grantees (person:lee, person:sam) now, who stop reading it if you answer with other words: a grant was consent to these",
    );
    const base = {
      fact: { facet: "identity", key: "role" },
      item: { id: "i", version: 3, status: "active" },
      event: { decision: "allow", reason: "r", policy_id: "p" },
      dropped: { grants: 0, grantees: [] },
    };
    expect(
      answeredLine({
        ...base,
        outcome: "unchanged",
        message: "unchanged: x",
        item: null,
        event: null,
      }),
    ).toBe("identity.role: unchanged: x");
    expect(answeredLine({ ...base, outcome: "written", message: "" })).toBe(
      "saved identity.role, confirmed: item i v3 (p)",
    );
    expect(
      answeredLine({
        ...base,
        outcome: "written",
        message: "",
        dropped: { grants: 1, grantees: ["person:sam"] },
      }),
    ).toMatch(
      /the earlier answer's grant \(person:sam\) not carried: a grant was consent to the old wording/,
    );
  });
});
