// The pure rules of card TW11 (ADR XXXX, packages/core/src/policy/withhold.ts):
// which items a row covers, when it is in force, which reader it keeps an
// item from, the levels' order and the "higher level" rule, the shape a set
// must have, and who may set or lift a row.
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import {
  AGENT_WITHHOLD_DAYS,
  covers,
  DEFAULT_WITHHOLD_LEVEL,
  evaluateLift,
  evaluateSet,
  facetOfContent,
  heldLevel,
  heldText,
  holding,
  inForce,
  levelRank,
  specProblems,
  WITHHOLD_AGENT_BOUND_ID,
  WITHHOLD_DUPLICATE_ID,
  WITHHOLD_LEVELS,
  WITHHOLD_NOT_PAUSED_ID,
  WITHHOLD_OWNER_ID,
  WITHHOLD_PAUSE_ID,
  WITHHOLD_RELEASE_ID,
  WITHHOLD_RESUME_ID,
  WITHHOLD_SET_ID,
  WITHHOLD_UNKNOWN_ID,
  type WithholdRow,
  withheldFrom,
} from "../../../src/policy/withhold.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { id, item } from "../plane/helpers.ts";

const AT = "2026-11-10T09:00:00Z";
const LATER = "2026-11-20T09:00:00Z";
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const sam: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const mine = (n: number, content: MemoryItem["content"] = `note ${n}`) =>
  item(n, { scope: "person:dana", owner: "person:dana", content } as Parameters<typeof item>[1]);

const row = (over: Partial<WithholdRow>): WithholdRow => ({
  id: id(900),
  person: "person:dana",
  target: "item",
  item_id: id(1),
  level: "private",
  set_by: "person:dana",
  set_at: AT,
  set_seq: 1,
  agent: false,
  ...over,
});

describe("what a row covers and when", () => {
  test("an item row covers its item of the person's own scope, owned by the person, and nothing else", () => {
    const r = row({});
    expect(covers(r, mine(1))).toBe(true);
    expect(covers(r, mine(2))).toBe(false);
    expect(covers(r, { ...mine(1), scope: "team:core" })).toBe(false);
    expect(covers(r, { ...mine(1), owner: "person:sam" })).toBe(false);
  });

  test("a facet row covers every item whose content is a record naming the facet; a pause covers the scope", () => {
    const facet = row({ target: "facet", facet: "expertise", item_id: undefined });
    expect(covers(facet, mine(1, { facet: "expertise", key: "db", value: "Postgres" }))).toBe(true);
    // A malformed record naming the facet is covered too: when unsure, hold it back.
    expect(covers(facet, mine(2, { facet: "expertise", note: "x" }))).toBe(true);
    expect(covers(facet, mine(3, { facet: "tone", key: "t", value: "dry" }))).toBe(false);
    expect(covers(facet, mine(4, "expertise in text only"))).toBe(false);
    expect(facetOfContent(["expertise"] as unknown as MemoryItem["content"])).toBeUndefined();
    const pause = row({ target: "pause", item_id: undefined });
    expect(covers(pause, mine(5))).toBe(true);
  });

  test("a row holds before its end, never at it, and always with none", () => {
    expect(inForce(row({ until: LATER }), AT)).toBe(true);
    expect(inForce(row({ until: LATER }), LATER)).toBe(false);
    expect(inForce(row({}), LATER)).toBe(true);
    expect(holding([row({ until: LATER }), row({ id: id(901) })], mine(1), LATER)).toHaveLength(1);
  });
});

describe("which reader a withhold keeps an item from", () => {
  test("every reader but the owner, while a row is in force; absent when none is", () => {
    const check = withheldFrom([row({ until: LATER })], AT);
    expect(check?.(sam, mine(1))).toBe(true);
    expect(check?.({ ...sam, memberships: ["person:dana"] }, mine(1))).toBe(true);
    expect(check?.(dana, mine(1))).toBe(false);
    expect(check?.({ ...dana, source: "model" }, mine(1))).toBe(false);
    expect(check?.(sam, mine(2))).toBe(false);
    expect(withheldFrom([row({ until: LATER })], LATER)).toBeUndefined();
    expect(withheldFrom([], AT)).toBeUndefined();
  });
});

describe("the levels (ADR 0065, decision 2)", () => {
  test("WeClone's four, lowest first; no level is private; several rows give the highest", () => {
    expect(WITHHOLD_LEVELS.map(levelRank)).toEqual([0, 1, 2, 3]);
    expect(DEFAULT_WITHHOLD_LEVEL).toBe("private");
    expect(heldLevel([])).toBeUndefined();
    expect(
      heldLevel([row({ level: "normal" }), row({ level: "sensitive" }), row({ level: "private" })]),
    ).toBe("sensitive");
  });

  test("public holds nothing back; normal needs an end; sensitive takes none; a pause takes no level", () => {
    expect(specProblems({ target: "item", level: "public" })).toHaveLength(1);
    expect(specProblems({ target: "item", level: "normal" })).toHaveLength(1);
    expect(specProblems({ target: "item", level: "normal", until: LATER })).toEqual([]);
    expect(specProblems({ target: "item", level: "sensitive", until: LATER })).toHaveLength(1);
    expect(specProblems({ target: "item", level: "sensitive" })).toEqual([]);
    expect(specProblems({ target: "pause", level: "sensitive" })).toHaveLength(1);
    expect(heldText(row({ until: LATER }))).toBe(`item ${id(1)}, level private, until ${LATER}`);
  });
});

describe("who may set and lift", () => {
  const spec = { target: "item" as const, item_id: id(1), level: "private" as const };

  test("the person, as user, from their own person context; an unknown item for anyone else's", () => {
    expect(evaluateSet(dana, spec, mine(1), [], { at: AT })).toMatchObject({
      decision: "allow",
      policy_id: WITHHOLD_SET_ID,
    });
    expect(evaluateSet(sam, spec, mine(1), [], { at: AT }).policy_id).toBe(WITHHOLD_UNKNOWN_ID);
    expect(evaluateSet(dana, spec, undefined, [], { at: AT }).policy_id).toBe(WITHHOLD_UNKNOWN_ID);
    expect(evaluateSet({ ...dana, source: "model" }, spec, mine(1), [], { at: AT }).policy_id).toBe(
      WITHHOLD_OWNER_ID,
    );
    expect(evaluateSet({ ...dana, level: "role" }, spec, mine(1), [], { at: AT }).policy_id).toBe(
      WITHHOLD_OWNER_ID,
    );
    expect(evaluateSet(dana, spec, mine(1), [row({})], { at: AT }).policy_id).toBe(
      WITHHOLD_DUPLICATE_ID,
    );
  });

  test("an agent only with an end within its bound, and never sensitive", () => {
    const end = (days: number) =>
      new Date(Date.parse(AT) + days * 86_400_000).toISOString().replace(".000Z", "Z");
    const asAgent = (over: object) =>
      evaluateSet(dana, { ...spec, ...over }, mine(1), [], { at: AT, delegated: true }).policy_id;
    expect(asAgent({})).toBe(WITHHOLD_AGENT_BOUND_ID);
    expect(asAgent({ until: end(AGENT_WITHHOLD_DAYS) })).toBe(WITHHOLD_SET_ID);
    expect(asAgent({ until: end(AGENT_WITHHOLD_DAYS + 1) })).toBe(WITHHOLD_AGENT_BOUND_ID);
    expect(asAgent({ level: "sensitive" })).toBe(WITHHOLD_AGENT_BOUND_ID);
  });

  test("a pause once; lifting is the person's own act, as user", () => {
    const pause = { target: "pause" as const, level: "private" as const };
    const paused = row({ target: "pause", item_id: undefined });
    expect(evaluateSet(dana, pause, undefined, [], { at: AT }).policy_id).toBe(WITHHOLD_PAUSE_ID);
    expect(evaluateSet(dana, pause, undefined, [paused], { at: AT }).policy_id).toBe(
      WITHHOLD_DUPLICATE_ID,
    );
    expect(evaluateLift(dana, "release", id(900), row({})).policy_id).toBe(WITHHOLD_RELEASE_ID);
    expect(evaluateLift(dana, "resume", "pause", paused).policy_id).toBe(WITHHOLD_RESUME_ID);
    expect(evaluateLift(dana, "resume", "pause", undefined).policy_id).toBe(WITHHOLD_NOT_PAUSED_ID);
    expect(evaluateLift({ ...dana, source: "model" }, "release", id(900), row({})).policy_id).toBe(
      WITHHOLD_OWNER_ID,
    );
    expect(evaluateLift({ ...dana, source: "model" }, "resume", "pause", paused).policy_id).toBe(
      WITHHOLD_OWNER_ID,
    );
    expect(evaluateLift(sam, "release", id(900), row({})).policy_id).toBe(WITHHOLD_UNKNOWN_ID);
    expect(evaluateLift(sam, "release", id(900), undefined).policy_id).toBe(WITHHOLD_UNKNOWN_ID);
  });
});
