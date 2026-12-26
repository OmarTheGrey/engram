// Card TW6: @engram/view's profileView and profileLines, the one grouping
// `engram twin profile`, the terminal interface's profile screen and the
// inspector's profile panel draw. They label what the plane answered and
// decide nothing: the sections, standings, counts and lists are the answer's.
import type { TwinProfile } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  firstGuess,
  PROFILE_FACETS,
  profileCounts,
  profileGuesses,
  profileLines,
  profileView,
} from "../src/profile.ts";

const empty = () => ({ confirmed: [], adopted: [], guessed: [], external: [] });
const base = { version: 1, valid_to: null, grants_used: [], chars: 10, scope: "person:dana" };
const RULE = "profile.twin/read/person";

function profile(over: Partial<TwinProfile> = {}): TwinProfile {
  const facets = Object.fromEntries(
    PROFILE_FACETS.map((f) => [f, empty()]),
  ) as unknown as TwinProfile["facets"];
  const fact = (
    n: number,
    standing: "confirmed" | "adopted" | "guessed",
    value: string | string[],
  ) => ({
    ...base,
    item_id: `id-${n}`,
    kind:
      standing === "guessed"
        ? ("model" as const)
        : standing === "adopted"
          ? ("import" as const)
          : ("user" as const),
    standing,
    valid_from: `2026-11-0${n}T00:00:00Z`,
    policy_id: RULE,
    facet: "expertise" as const,
    key: `k${n}`,
    value,
    corrects: [] as string[],
  });
  facets.expertise = {
    confirmed: [{ ...fact(1, "confirmed", ["TypeScript", "Postgres"]), corrects: ["id-9"] }],
    adopted: [{ ...fact(5, "adopted", "billing"), scope: "role:rm" }],
    guessed: [fact(2, "guessed", "billing")],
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
          policy_id: RULE,
          class: "semantic",
          content: "Dana keeps\na blue mug.",
          problem: "its content is text, not a record {facet, key, value}",
        },
      ],
      episodic: [],
      procedural: [],
    },
    waiting: [
      {
        item_id: "id-6",
        version: 1,
        scope: "person:dana",
        class: "semantic",
        kind: "import",
        facet: "tone",
        content: { facet: "tone", key: "register", value: "plain" },
        valid_from: "2026-11-06T00:00:00Z",
        valid_to: null,
        proposal: {
          action: "update",
          facet: "tone",
          key: "register",
          value: "plain",
          replaces: [
            {
              item_id: "id-3",
              version: 1,
              value: "formal",
              valid_from: "2026-11-01T00:00:00Z",
              valid_to: null,
              kind: "model",
            },
          ],
          same_as: null,
          reason: "only person:dana's own user-sourced write supersedes",
          line: "- UPDATE::plain",
        },
      },
    ],
    not_owned: [{ item_id: "id-7", reason: "owned by person:hr, not person:dana: ..." }],
    budget: {
      unit: "characters",
      limit: 100,
      used: 30,
      omitted: 3,
      cut: 2,
      left_out: [{ item_id: "id-4", reason: "left out by the budget: ..." }],
    },
    ...over,
  };
}

const colleague = () =>
  profile({
    reader: "person:sam",
    waiting: null,
    not_owned: null,
    budget: { unit: "characters", limit: 100, used: 30, omitted: 1, cut: 0, left_out: null },
  });

describe("profileView", () => {
  it("lists each facet's facts in standing order, counts each standing, and names the empty facets", () => {
    const v = profileView(profile());
    expect(v.sections.map((s) => s.facet)).toEqual(["expertise"]);
    expect(
      v.sections[0]?.rows.map((r) => [r.itemId, r.standing, r.label, r.value, r.scope]),
    ).toEqual([
      ["id-1", "confirmed", "k1", "TypeScript; Postgres", null],
      ["id-5", "adopted", "k5", "billing", "role:rm"],
      ["id-2", "guessed", "k2", "billing", null],
    ]);
    expect(v.empty).toEqual(PROFILE_FACETS.filter((f) => f !== "expertise"));
    expect(v.counts).toEqual({
      facts: 3,
      confirmed: 1,
      adopted: 1,
      guessed: 1,
      external: 0,
      notes: 1,
      waiting: 1,
    });
    expect(profileCounts(v)).toBe(
      "3 facts (1 confirmed, 1 adopted, 1 guessed, 0 external), 1 note, 1 waiting for you",
    );
  });

  it("gives the notes their own heading with no standing word, on one line, with why", () => {
    const [row] = profileView(profile()).notes;
    expect(row).toMatchObject({
      itemId: "id-3",
      label: "semantic",
      standing: null,
      value: "Dana keeps a blue mug.",
      validity: "2026-11-03 to 2026-12-31T00:00:00Z",
      valid_from: "2026-11-03T00:00:00Z",
      valid_to: "2026-12-31T00:00:00Z",
      problem: "its content is text, not a record {facet, key, value}",
    });
  });

  it("tells the owner what waits, what was left out and what others own; a colleague only the counts", () => {
    const own = profileView(profile());
    expect(own.budget).toBe("30 of 100 characters, 3 omitted (2 cut by the read limit)");
    expect(own.waiting.map((r) => [r.itemId, r.label, r.policy_id])).toEqual([
      ["id-6", "tone", null],
    ]);
    // Card TW7: what accepting it would do to its slot.
    const waiting =
      "update: would replace id-3 (formal, model); it cannot be accepted as it stands: write the new value yourself, which ends id-3 and answers this proposal";
    expect(own.waiting[0]?.proposal).toBe(waiting);
    expect(profileLines(profile())).toContain(`    ${waiting}`);
    // Card TW7's review fix pass: a correction names the guess it corrected.
    expect(own.sections[0]?.rows[0]?.corrects).toBe("corrects the twin's guess id-9");
    expect(own.leftOut).toEqual([{ itemId: "id-4", reason: "left out by the budget: ..." }]);
    expect(own.notOwned.map((l) => l.itemId)).toEqual(["id-7"]);
    const other = profileView(colleague());
    expect(other.own).toBe(false);
    expect(other.budget).toBe("30 of 100 characters, 1 omitted");
    expect([other.waiting, other.leftOut, other.notOwned]).toEqual([[], [], []]);
    expect(profileCounts(other)).not.toContain("waiting");
    const text = profileLines(colleague()).join("\n");
    expect(text).not.toContain("shown to you only");
    expect(text).not.toContain("waiting for you");
  });
});

describe("profileLines", () => {
  it("prints the heading, the counts, each facet's rows, the notes and what waits", () => {
    const lines = profileLines(profile());
    expect(lines[0]).toBe(
      "twin profile of person:dana as person:dana at 2026-12-05T10:00:00Z, read read-1",
    );
    expect(lines[1]).toBe(
      "3 facts (1 confirmed, 1 adopted, 1 guessed, 0 external), 1 note, 1 waiting for you; 30 of 100 characters, 3 omitted (2 cut by the read limit)",
    );
    expect(lines).toContain(
      `  confirmed  k1: TypeScript; Postgres  (user, since 2026-11-01, ${RULE}, id-1; corrects the twin's guess id-9)`,
    );
    expect(lines).toContain(
      `  adopted    k5: billing  (import, in role:rm, since 2026-11-05, ${RULE}, id-5)`,
    );
    expect(lines).toContain("notes, no facet");
    expect(lines).toContain(
      `  semantic: Dana keeps a blue mug.  (user, 2026-11-03 to 2026-12-31T00:00:00Z, ${RULE}, id-3)`,
    );
    expect(lines).toContain("waiting for you: your own candidates, not yet accepted");
    expect(lines).toContain("left out by the budget (shown to you only)");
    expect(lines).toContain("in your person scope, owned by someone else (shown to you only)");
  });
});

describe("the confirm action's first guess (card TW8)", () => {
  it("offers the first guessed fact on the person's own profile, and nothing on a colleague's", () => {
    expect(firstGuess(profileView(profile()))).toBe("id-2");
    expect(firstGuess(profileView(colleague()))).toBeUndefined();
  });

  it("shows a confirmed fact's guess in its line", () => {
    const p = profile();
    const [row] = p.facets.expertise.confirmed;
    if (row === undefined) throw new Error("the fixture holds a confirmed fact");
    p.facets.expertise.confirmed = [{ ...row, confirms: ["id-7"] }];
    const v = profileView(p);
    expect(v.sections[0]?.rows[0]?.confirms).toBe("confirms the twin's guess id-7");
    expect(profileLines(p).join("\n")).toContain("; confirms the twin's guess id-7)");
  });

  it("lists every guess with its words, a guessed note too, on the person's own profile only (the review's finding 9)", () => {
    const p = profile();
    const [note] = p.unfaceted.semantic;
    if (note === undefined) throw new Error("the fixture holds a note");
    p.unfaceted.semantic = [{ ...note, item_id: "id-8", kind: "model", standing: "guessed" }];
    expect(profileGuesses(profileView(p))).toEqual([
      { itemId: "id-2", label: "k2", words: "billing" },
      { itemId: "id-8", label: "semantic", words: "Dana keeps a blue mug." },
    ]);
    expect(profileGuesses(profileView(colleague()))).toEqual([]);
  });
});
