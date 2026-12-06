// Card TW40 against card TW7's keyed write (writeFact) and card TW9's
// interview answer, after card TW61's content floor: inside a topic or a
// window Dana declared, a keyed fact and an interview answer are refused like
// any write, under engram/write/consent, with the declared opt-out's reason,
// which names the opt-out and never the words; nothing is recorded. Outside
// them each lands. Through the real Plane over the fake store, under the
// twin profile.
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/plane.ts";
import { CONSENT_ID } from "../../../src/policy/consent.ts";
import { answerInterview } from "../../../src/twin/interview.ts";
import { writeFact } from "../../../src/twin/slots.ts";
import { TWIN } from "./consent-workload.ts";
import { fresh, id } from "./helpers.ts";

const AT = "2026-11-10T09:00:00.000Z";
const LATER = "2026-11-10T12:00:00.000Z";
const dana: Actor & { source: "user" } = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const agent: Actor = { ...dana, source: "model" };

function workspace() {
  const env = fresh(TWIN);
  let n = 0;
  return { ...env, newId: () => id(700_000 + ++n) };
}

describe("a declared opt-out refuses a keyed fact (card TW7)", () => {
  test("inside a declared topic: refused under engram/write/consent, its reason naming the opt-out and not the words", async () => {
    const { deps, plane } = workspace();
    const d = await plane.declareConsent(dana, { scope: "person:dana", topic: "mornings" }, AT);
    const before = plane.events().length;
    for (const actor of [dana, agent]) {
      const r = await writeFact(
        deps,
        actor,
        { fact: { facet: "preferences", key: "meetings", value: "no meetings in the mornings" } },
        AT,
      );
      expect(r.event?.decision).toBe("deny");
      expect(r.event?.policy_id).toBe(CONSENT_ID);
      expect(r.event?.reason).toContain(`declared opt-out ${d.opt_out?.id}`);
      expect(r.event?.reason).not.toMatch(/mornings|meetings/);
    }
    expect(plane.events().length - before).toBe(2);
    expect(plane.events().every((e) => e.op !== "write" || e.decision === "deny")).toBe(true);
    // A fact the topic does not cover lands.
    const other = await writeFact(
      deps,
      dana,
      { fact: { facet: "preferences", key: "editor", value: "a quiet editor" } },
      AT,
    );
    expect(other.event?.decision).toBe("allow");
  });

  test("inside a declared window (Incognito): refused; after it, the same fact lands", async () => {
    const { deps, plane } = workspace();
    const d = await plane.declareConsent(dana, { scope: "person:dana" }, AT, { forSeconds: 3_600 });
    const fact = { fact: { facet: "preferences", key: "tone", value: "plain words" } };
    const inside = await writeFact(deps, dana, fact, AT);
    expect(inside.event).toMatchObject({ decision: "deny", policy_id: CONSENT_ID });
    expect(inside.event?.reason).toContain(`declared opt-out ${d.opt_out?.id}`);
    expect(inside.event?.reason).not.toContain("plain words");
    const after = await writeFact(deps, dana, fact, LATER);
    expect(after.event?.decision).toBe("allow");
  });
});

describe("a declared opt-out refuses an interview answer (card TW9)", () => {
  test("inside a declared topic, by the person and by the agent: refused with the opt-out's reason", async () => {
    const { plane, newId } = workspace();
    const d = await plane.declareConsent(dana, { scope: "person:dana", topic: "payroll" }, AT);
    for (const actor of [dana, agent]) {
      const r = await answerInterview(plane, actor, {
        at: AT,
        question: "role",
        answer: "I run payroll for the region",
        newId,
      });
      expect(r.event).toMatchObject({ decision: "deny", policy_id: CONSENT_ID });
      expect(r.event?.reason).toContain(`declared opt-out ${d.opt_out?.id}`);
      expect(r.event?.reason).not.toMatch(/payroll|region/);
      expect(r.item).toBeNull();
    }
  });

  test("inside a declared window: refused; after it, the answer lands", async () => {
    const { plane, newId } = workspace();
    await plane.declareConsent(dana, { scope: "person:dana" }, AT, { forSeconds: 3_600 });
    const answer = { question: "team", answer: "the platform team", newId };
    const inside = await answerInterview(plane, dana, { ...answer, at: AT });
    expect(inside.event).toMatchObject({ decision: "deny", policy_id: CONSENT_ID });
    expect(inside.event?.reason).not.toContain("platform");
    const after = await answerInterview(plane, dana, { ...answer, at: LATER });
    expect(after.event?.decision).toBe("allow");
  });
});
