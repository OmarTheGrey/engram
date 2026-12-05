// Card TW6: @engram/view's profileView and profileLines, the one grouping
// `engram twin profile`, the terminal interface's profile screen and the
// inspector's profile panel draw. They label what the plane answered and
// decide nothing: the sections, counts and left-out list are the answer's.
import type { TwinProfile } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import { PROFILE_FACETS, profileLines, profileView } from "../src/profile.ts";

const empty = () => ({ confirmed: [], guessed: [], external: [] });
const base = {
  version: 1,
  valid_to: null,
  grants_used: [],
  chars: 10,
};

function profile(over: Partial<TwinProfile> = {}): TwinProfile {
  const facets = Object.fromEntries(
    PROFILE_FACETS.map((f) => [f, empty()]),
  ) as unknown as TwinProfile["facets"];
  facets.expertise = {
    confirmed: [
      {
        ...base,
        item_id: "id-1",
        kind: "user",
        standing: "confirmed",
        valid_from: "2026-11-01T00:00:00Z",
        policy_id: "profile.twin/read/person",
        key: "work_skills",
        value: ["TypeScript", "Postgres"],
      },
    ],
    guessed: [
      {
        ...base,
        item_id: "id-2",
        kind: "model",
        standing: "guessed",
        valid_from: "2026-11-02T00:00:00Z",
        policy_id: "profile.twin/read/person",
        key: "domains",
        value: "billing",
      },
    ],
    external: [],
  };
  return {
    person: "person:dana",
    reader: "person:dana",
    read_id: "read-1",
    at: "2026-12-05T10:00:00Z",
    valid_at: "2026-12-05T10:00:00Z",
    facets,
    unfaceted: {
      semantic: [
        {
          ...base,
          item_id: "id-3",
          kind: "user",
          standing: "confirmed",
          valid_from: "2026-11-03T00:00:00Z",
          valid_to: "2026-12-31T00:00:00Z",
          policy_id: "profile.twin/read/person",
          class: "semantic",
          content: "Dana keeps\na blue mug.",
          problem: "its content is text, not a record {facet, key, value}",
        },
      ],
      episodic: [],
      procedural: [],
    },
    budget: {
      unit: "characters",
      limit: 100,
      used: 30,
      omitted: 1,
      left_out: [{ item_id: "id-4", reason: "left out by the budget: ..." }],
    },
    ...over,
  };
}

describe("profileView", () => {
  it("lists the facets that hold a fact, confirmed before guessed, and names the empty ones", () => {
    const v = profileView(profile());
    expect(v.sections.map((s) => s.facet)).toEqual(["expertise"]);
    expect(v.sections[0]?.rows.map((r) => [r.itemId, r.standing, r.label, r.value])).toEqual([
      ["id-1", "confirmed", "work_skills", "TypeScript; Postgres"],
      ["id-2", "guessed", "domains", "billing"],
    ]);
    expect(v.empty).toEqual(PROFILE_FACETS.filter((f) => f !== "expertise"));
    expect(v.counts).toEqual({ facts: 2, confirmed: 1, guessed: 1, external: 0, other: 1 });
  });

  it("puts the items that are no fact apart, on one line, with why", () => {
    const [row] = profileView(profile()).other;
    expect(row).toMatchObject({
      itemId: "id-3",
      label: "semantic",
      value: "Dana keeps a blue mug.",
      validity: "2026-11-03 to 2026-12-31",
      problem: "its content is text, not a record {facet, key, value}",
    });
  });

  it("tells the owner what was left out, and a colleague nothing of it", () => {
    const own = profileView(profile());
    expect(own.own).toBe(true);
    expect(own.budget).toBe("30 of 100 characters, 1 left out");
    expect(own.leftOut).toEqual([{ itemId: "id-4", reason: "left out by the budget: ..." }]);
    const other = profileView(
      profile({
        reader: "person:sam",
        budget: { unit: "characters", limit: 100, used: 30, omitted: null, left_out: null },
      }),
    );
    expect(other.own).toBe(false);
    expect(other.budget).toBe("30 of 100 characters");
    expect(other.leftOut).toEqual([]);
    expect(profileLines(profile({ reader: "person:sam" })).join("\n")).not.toContain("left out (");
  });
});

describe("profileLines", () => {
  it("prints the heading, the counts, each facet's rows and the rest", () => {
    const lines = profileLines(profile());
    expect(lines[0]).toBe(
      "twin profile of person:dana as person:dana at 2026-12-05T10:00:00Z, read read-1",
    );
    expect(lines[1]).toBe(
      "2 facts (1 confirmed, 1 guessed, 0 external), 1 other item; 30 of 100 characters, 1 left out",
    );
    expect(lines).toContain("expertise");
    expect(lines).toContain(
      "  confirmed  work_skills: TypeScript; Postgres  (user, since 2026-11-01, profile.twin/read/person, id-1)",
    );
    expect(lines).toContain("not facts, by class");
    expect(lines).toContain("left out (shown to you only)");
    expect(lines).toContain("  id-4: left out by the budget: ...");
  });
});
