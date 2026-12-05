// Card TW6: the facet vocabulary and the profile fact record's check
// (src/twin/facets.ts). Pure: no plane, no gate.
import { describe, expect, test } from "vitest";
import {
  checkProfileFact,
  FACET_DESCRIPTIONS,
  FACETS,
  FACT_KEY,
  FACT_LIST_MAX,
  FACT_VALUE_MAX,
  factOf,
  MEMOBASE_WORK_KEYS,
  profileFactOf,
  SUGGESTED_KEYS,
} from "../../../src/twin/facets.ts";

const problem = (content: unknown) => {
  const c = checkProfileFact(content);
  return c.ok ? null : c.problem;
};

describe("the facet vocabulary", () => {
  test("is ADR 0063's closed list of nine, in its order", () => {
    expect(FACETS).toEqual([
      "identity",
      "expertise",
      "projects",
      "people",
      "decisions",
      "preferences",
      "tone",
      "boundaries",
      "employment",
    ]);
    expect(Object.keys(FACET_DESCRIPTIONS)).toEqual([...FACETS]);
    expect(Object.keys(SUGGESTED_KEYS)).toEqual([...FACETS]);
  });

  test("suggests only keys of the right form, Memobase's work sub-topics among them", () => {
    const all = Object.values(SUGGESTED_KEYS).flat();
    for (const key of all) expect(key, key).toMatch(FACT_KEY);
    expect(new Set(all).size).toBe(all.length - 1); // tools is offered under two facets
    for (const key of MEMOBASE_WORK_KEYS) expect(all, key).toContain(key);
    expect(SUGGESTED_KEYS.employment).toEqual(
      expect.arrayContaining(["company", "title", "working_industry"]),
    );
    expect(SUGGESTED_KEYS.expertise).toContain("work_skills");
    expect(SUGGESTED_KEYS.projects).toContain("previous_projects");
  });
});

describe("checkProfileFact", () => {
  test("accepts a record with a facet, a key and a text or list value", () => {
    expect(checkProfileFact({ facet: "tone", key: "register", value: "plain" })).toEqual({
      ok: true,
      fact: { facet: "tone", key: "register", value: "plain" },
    });
    expect(
      checkProfileFact({ facet: "expertise", key: "work_skills", value: ["Go", "SQL"] }).ok,
    ).toBe(true);
    expect(checkProfileFact({ facet: "people", key: "defers-to.security", value: "Ana" }).ok).toBe(
      true,
    );
  });

  test("says why text, a list, null or a record with no facet is not a fact", () => {
    expect(problem("Dana likes tea")).toMatch(/text, not a record/);
    expect(problem(["a"])).toMatch(/not a record/);
    expect(problem(null)).toMatch(/not a record/);
    expect(problem({ key: "x", value: "y" })).toMatch(/no facet/);
  });

  test("refuses a facet outside the closed list, naming it", () => {
    expect(problem({ facet: "hobbies", key: "sport", value: "climbing" })).toMatch(
      /"hobbies" is not one of identity, expertise/,
    );
    expect(problem({ facet: "Identity", key: "name", value: "Dana" })).toMatch(/"Identity"/);
    expect(problem({ facet: 3, key: "name", value: "Dana" })).toMatch(/3 is not one of/);
  });

  test("refuses a key not of the form, or too long", () => {
    expect(problem({ facet: "tone", key: "Register", value: "plain" })).toMatch(/its key/);
    expect(problem({ facet: "tone", key: "my key", value: "plain" })).toMatch(/its key/);
    expect(problem({ facet: "tone", key: "", value: "plain" })).toMatch(/its key/);
    expect(problem({ facet: "tone", key: "_x", value: "plain" })).toMatch(/its key/);
    expect(problem({ facet: "tone", key: "a".repeat(65), value: "plain" })).toMatch(/at most 64/);
    expect(checkProfileFact({ facet: "tone", key: "a".repeat(64), value: "plain" }).ok).toBe(true);
  });

  test("refuses a blank, long, empty or non-text value", () => {
    expect(problem({ facet: "tone", key: "k", value: "  " })).toMatch(/its value/);
    expect(problem({ facet: "tone", key: "k", value: "x".repeat(FACT_VALUE_MAX + 1) })).toMatch(
      /its value/,
    );
    expect(
      checkProfileFact({ facet: "tone", key: "k", value: "x".repeat(FACT_VALUE_MAX) }).ok,
    ).toBe(true);
    expect(problem({ facet: "tone", key: "k", value: [] })).toMatch(/its value/);
    expect(problem({ facet: "tone", key: "k", value: Array(FACT_LIST_MAX + 1).fill("x") })).toMatch(
      /its value/,
    );
    expect(problem({ facet: "tone", key: "k", value: ["ok", ""] })).toMatch(/its value/);
    expect(problem({ facet: "tone", key: "k", value: 3 })).toMatch(/its value/);
    expect(problem({ facet: "tone", key: "k" })).toMatch(/its value/);
  });

  test("refuses fields beyond facet, key and value, naming them", () => {
    expect(problem({ facet: "tone", key: "k", value: "v", note: "x" })).toMatch(
      /beyond facet, key and value: note/,
    );
  });
});

describe("factOf and profileFactOf", () => {
  test("a profile fact is a semantic item: an episodic or procedural one never is", () => {
    const content = { facet: "tone", key: "register", value: "plain" };
    expect(factOf({ class: "semantic", content }).ok).toBe(true);
    const episodic = factOf({ class: "episodic", content });
    expect(episodic.ok ? null : episodic.problem).toMatch(/episodic: a profile fact is a semantic/);
    expect(factOf({ class: "procedural", content: { body: "b", tools: [] } }).ok).toBe(false);
  });

  test("profileFactOf checks a facet, key and value as a surface takes them", () => {
    expect(profileFactOf("employment", "title", "Staff engineer")).toEqual({
      ok: true,
      fact: { facet: "employment", key: "title", value: "Staff engineer" },
    });
    expect(profileFactOf("salary", "base", "x").ok).toBe(false);
  });
});
