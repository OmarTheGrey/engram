// Card TW10: @engram/view's twin profile screen, which the inspector's
// `#/twin` page and the terminal interface's profile screen both draw. It
// arranges what the plane answered (the profile, who can read each line,
// what the person holds back) and decides nothing: the acts a line offers
// are affordances the plane still decides, and an outcome carries the
// plane's decision, rule, reason and event as they came.
import type {
  MemoryItem,
  TwinConfirmResponse,
  TwinFactResponse,
  TwinProfileResponse,
  WhoCanReadAnswer,
  WithholdChangeResponse,
  WithholdListResponse,
  WriteResponse,
} from "@engram/sdk";
import { describe, expect, it } from "vitest";
import { PROFILE_FACETS } from "../src/profile.ts";
import {
  actQuestion,
  askedLines,
  confirmOutcome,
  correctionOf,
  correctOutcome,
  parseTwinRoute,
  retiredVersion,
  retireOf,
  retireOutcome,
  sourceWords,
  TWIN_ACTS,
  twinHref,
  twinLines,
  twinReaders,
  twinScreen,
  withholdOutcome,
} from "../src/twin.ts";
import { parseRoute } from "../src/view.ts";

type Profile = TwinProfileResponse["profile"];
const RULE = "profile.twin/read/person";
const empty = () => ({ confirmed: [], adopted: [], guessed: [], external: [] });
const fact = (
  id: string,
  facet: string,
  key: string,
  value: string | string[],
  standing: "confirmed" | "guessed",
  over: Record<string, unknown> = {},
) => ({
  item_id: id,
  version: 1,
  scope: "person:dana",
  kind: standing === "guessed" ? ("model" as const) : ("user" as const),
  standing,
  valid_from: "2026-11-01T00:00:00Z",
  valid_to: null,
  policy_id: RULE,
  grants_used: [] as string[],
  chars: 10,
  facet,
  key,
  value,
  corrects: [] as string[],
  ...over,
});

function answer(reader = "person:dana", over: Partial<Profile> = {}): TwinProfileResponse {
  const facets = Object.fromEntries(
    PROFILE_FACETS.map((f) => [f, empty()]),
  ) as unknown as Profile["facets"];
  facets.expertise = {
    ...empty(),
    confirmed: [fact("f-1", "expertise", "domains", ["releases", "incidents"], "confirmed")],
  } as Profile["facets"]["expertise"];
  facets.people = {
    ...empty(),
    confirmed: [fact("f-2", "people", "works_with", "Lee", "confirmed", { version: 3 })],
  } as Profile["facets"]["people"];
  facets.tone = {
    ...empty(),
    guessed: [fact("g-1", "tone", "register", "plain", "guessed")],
  } as Profile["facets"]["tone"];
  facets.preferences = {
    ...empty(),
    confirmed: [
      fact("f-3", "preferences", "meetings", "afternoons", "confirmed", {
        scope: "role:release-manager",
        confirms: ["g-0"],
      }),
    ],
  } as Profile["facets"]["preferences"];
  return {
    profile: {
      person: "person:dana",
      reader,
      read_id: "read-1",
      at: "2026-12-01T00:00:00Z",
      valid_at: "2026-12-01T00:00:00Z",
      facets,
      unfaceted: {
        semantic: [
          {
            item_id: "n-1",
            version: 1,
            scope: "person:dana",
            kind: "user",
            standing: "confirmed",
            valid_from: "2026-11-01T00:00:00Z",
            valid_to: null,
            policy_id: RULE,
            grants_used: [],
            chars: 8,
            class: "semantic",
            content: "A note.",
            problem: "its content is text, not a record {facet, key, value}",
          },
        ],
        episodic: [],
        procedural: [],
      },
      waiting: [
        {
          item_id: "w-1",
          version: 1,
          scope: "person:dana",
          class: "semantic",
          kind: "import",
          facet: "tone",
          content: { facet: "tone", key: "register", value: "warm" },
          valid_from: "2026-11-06T00:00:00Z",
          valid_to: null,
          proposal: null,
        },
      ],
      not_owned: [],
      budget: { unit: "characters", limit: 100, used: 40, omitted: 0, cut: 0, left_out: [] },
      ...over,
    },
    sync: null,
    policy: "profile.twin v1",
  } as unknown as TwinProfileResponse;
}

const members = (scope: string) => ({
  kind: "members" as const,
  scope,
  level: "person" as const,
  policy_id: "profile.twin/read/person",
  reason: `every member of ${scope}`,
});
const grant = (to: string) => ({
  kind: "grant" as const,
  to,
  grant: `grants[0]:${to}`,
  grant_detail: {
    to,
    class: "semantic" as const,
    mode: "read" as const,
    expires: "2026-12-31T00:00:00.000Z",
  },
  policy_id: "profile.twin/read/grants",
  reason: `every actor the grant to ${to} names`,
});
const who = (over: Partial<WhoCanReadAnswer>): WhoCanReadAnswer =>
  ({
    answered: true,
    target: "x",
    at: "2026-12-01T00:00:00Z",
    reason: "answered",
    readers: [members("person:dana")],
    grants_shown: "all",
    closed: null,
    dormant: [],
    ...over,
  }) as WhoCanReadAnswer;

const held = (rows: Partial<WithholdListResponse["withholds"][number]>[]): WithholdListResponse =>
  ({
    answered: true,
    reason: "listed",
    person: "person:dana",
    paused: false,
    withholds: rows.map((r, i) => ({
      id: `h-${i + 1}`,
      person: "person:dana",
      target: "item",
      level: "private",
      set_by: "person:dana",
      set_at: "2026-12-01T00:00:00Z",
      set_seq: 9,
      agent: false,
      in_force: true,
      attestation: null,
      ...r,
    })),
  }) as WithholdListResponse;

describe("the twin route", () => {
  it("is #/twin for the viewer's own and #/twin/<person> for a person's, which parseRoute names", () => {
    expect(twinHref()).toBe("#/twin");
    expect(twinHref("person:dana")).toBe("#/twin/person%3Adana");
    expect(parseTwinRoute("#/twin")).toEqual({ person: null });
    expect(parseTwinRoute("#/twin/")).toEqual({ person: null });
    expect(parseTwinRoute(twinHref("person:dana"))).toEqual({ person: "person:dana" });
    expect(parseTwinRoute("#/twin/a/b")).toBeUndefined();
    expect(parseTwinRoute("#/twin/%E0%A4%A")).toBeUndefined();
    expect(parseTwinRoute("#/twins")).toBeUndefined();
    expect(parseRoute("#/twin")).toEqual({ page: "twin", person: null });
    expect(parseRoute(twinHref("person:sam"))).toEqual({ page: "twin", person: "person:sam" });
    expect(parseRoute("#/item/x")).toEqual({ page: "item", itemId: "x" });
  });
});

describe("twinScreen", () => {
  it("lays the person's own twin out by facet, confirmed apart from guessed, with the notes and what waits", () => {
    const v = twinScreen(answer());
    expect(v.own).toBe(true);
    expect(v.heading).toBe("Your twin");
    expect(v.counts).toBe("5 lines: 3 confirmed, 1 guessed, 1 note; 1 waiting for you");
    expect(v.sections.map((s) => s.facet)).toEqual(["expertise", "people", "preferences", "tone"]);
    expect(twinLines(v).map((l) => [l.itemId, l.badge, l.group])).toEqual([
      ["f-1", "confirmed", "fact"],
      ["f-2", "confirmed", "fact"],
      ["f-3", "confirmed", "fact"],
      ["g-1", "guessed", "fact"],
      ["n-1", "note", "note"],
      ["w-1", "waiting", "waiting"],
    ]);
    // A list-valued fact keeps its entries; the version is the answer's.
    const [domains] = v.sections[0]?.lines ?? [];
    expect(domains?.values).toEqual(["releases", "incidents"]);
    expect(domains?.value).toBe("releases; incidents");
    expect(v.sections[1]?.lines[0]?.version).toBe(3);
    // A fact elsewhere than the person scope names its scope; a confirmation names its guess.
    expect(v.sections[2]?.lines[0]?.scope).toBe("role:release-manager");
    expect(v.sections[2]?.lines[0]?.notes).toEqual(["confirms the twin's guess g-0"]);
    expect(v.standings.map((s) => [s.standing, s.count])).toEqual([
      ["confirmed", 3],
      ["adopted", 0],
      ["guessed", 1],
      ["external", 0],
    ]);
    // The readers are asked of every fact and note, not of what waits.
    expect(askedLines(v).map((l) => l.itemId)).toEqual(["f-1", "f-2", "f-3", "g-1", "n-1"]);
  });

  it("offers the person's own lines the acts the card names, and a grantee's none", () => {
    const own = twinScreen(answer(), {
      withholds: held([{ target: "item", item_id: "f-2" }]),
    });
    const acts = Object.fromEntries(twinLines(own).map((l) => [l.itemId, l.acts]));
    expect(acts).toEqual({
      "f-1": ["correct", "retire", "withhold"],
      "f-2": ["correct", "retire", "release"],
      // In a role scope: a withhold holds back the person scope's items only.
      "f-3": ["correct", "retire"],
      "g-1": ["correct", "retire", "confirm", "withhold"],
      "n-1": ["retire", "withhold"],
      "w-1": [],
    });
    for (const a of Object.values(acts).flat()) expect(TWIN_ACTS).toContain(a);
    const sams = twinScreen(answer("person:sam", { waiting: null }));
    expect(sams.own).toBe(false);
    expect(sams.heading).toBe("person:dana's twin, as you may see it");
    expect(sams.counts).toBe("5 lines: 3 confirmed, 1 guessed, 1 note");
    expect(twinLines(sams).every((l) => l.acts.length === 0)).toBe(true);
  });

  it("offers no act on a profile read as of another time: an act is made now, on what holds now (fix pass, 4)", () => {
    const past = twinScreen(answer("person:dana", { valid_at: "2026-11-15T00:00:00Z" }));
    expect(past.asOf).toBe("2026-11-15T00:00:00Z");
    expect(twinLines(past).every((l) => l.acts.length === 0)).toBe(true);
  });

  it("marks what is held back from the withholds listed: an item's, a facet's and a pause, never an ended one", () => {
    const v = twinScreen(answer(), {
      withholds: held([
        { target: "item", item_id: "f-1" },
        { target: "facet", facet: "tone", until: "2026-12-24T00:00:00Z" },
        { target: "item", item_id: "n-1", in_force: false },
      ]),
    });
    const by = Object.fromEntries(twinLines(v).map((l) => [l.itemId, l.withheld]));
    expect(by["f-1"]).toEqual([
      { id: "h-1", what: "this item", until: null, level: "private", releasable: true },
    ]);
    expect(by["g-1"]).toEqual([
      {
        id: "h-2",
        what: "facet tone",
        until: "2026-12-24T00:00:00Z",
        level: "private",
        releasable: true,
      },
    ]);
    expect(by["n-1"]).toEqual([]);
    const paused = twinScreen(answer(), {
      withholds: { ...held([{ target: "pause" }]), paused: true },
    });
    expect(paused.paused).toBe(true);
    // A pause holds every line back, and is lifted on the withhold screen (resume), not here.
    const f1 = twinLines(paused)[0];
    expect(f1?.withheld[0]?.releasable).toBe(false);
    expect(f1?.acts).toEqual(["correct", "retire"]);
    // Another reader is never shown the person's withholds.
    expect(
      twinLines(twinScreen(answer("person:sam"), { withholds: held([{ item_id: "f-1" }]) }))[0]
        ?.withheld,
    ).toEqual([]);
  });

  it("names who can read each line from the plane's answer, and counts the audience", () => {
    const readers = new Map<string, WhoCanReadAnswer>([
      ["f-1", who({ readers: [members("person:dana"), grant("person:sam")] })],
      ["f-2", who({ readers: [members("person:dana"), grant("person:sam"), grant("person:lee")] })],
      [
        "g-1",
        who({
          readers: [],
          closed: {
            policy_id: "engram/withhold/set",
            reason: "kept from every reader but its owner",
          },
          dormant: [{ grant: "grants[0]:person:sam", reason: "admits nobody now" }],
        }),
      ],
    ]);
    const v = twinScreen(answer(), { readers });
    const line = (id: string) => twinLines(v).find((l) => l.itemId === id);
    expect(line("f-1")?.readers?.summary).toBe(
      "you, person:sam (grant until 2026-12-31T00:00:00.000Z)",
    );
    expect(line("f-1")?.readers?.readers.map((r) => [r.who, r.how])).toEqual([
      ["you", "owner"],
      ["person:sam", "grant until 2026-12-31T00:00:00.000Z"],
    ]);
    expect(line("g-1")?.readers?.summary).toBe("only you: held back");
    expect(line("g-1")?.readers?.closed?.policyId).toBe("engram/withhold/set");
    expect(line("g-1")?.readers?.dormant).toEqual([
      { grant: "grants[0]:person:sam", reason: "admits nobody now" },
    ]);
    expect(line("f-3")?.readers).toBeNull();
    expect(v.audience).toEqual([
      { who: "person:sam", lines: 2 },
      { who: "person:lee", lines: 1 },
    ]);
    expect(v.withheldCount).toBe(1);
  });

  it("labels a grantee's view: the owner by name, the grantee as you, only its own grants shown", () => {
    const r = twinReaders(
      who({ readers: [members("person:dana"), grant("person:sam")], grants_shown: "yours" }),
      "person:sam",
      "person:dana",
    );
    expect(r.summary).toBe("you, person:dana");
    expect(r.yoursOnly).toBe(true);
    expect(r.shared).toBe(true);
    expect(
      twinReaders(who({ answered: false, readers: [] }), "person:sam", "person:dana").summary,
    ).toBe("not told to you");
    expect(twinReaders(who({ readers: [] }), "person:dana", "person:dana").summary).toBe(
      "nobody now",
    );
    expect(
      twinReaders(
        who({ readers: [members("person:dana"), members("team:core")] }),
        "person:dana",
        "person:dana",
      ).readers.map((x) => [x.who, x.how]),
    ).toEqual([
      ["you", "owner"],
      ["members of team:core", "member, reading as person"],
    ]);
  });

  it("says where a line's words came from, by the kind and standing the plane recorded", () => {
    expect(sourceWords("user", "confirmed", true)).toBe("your own words");
    expect(sourceWords("user", "confirmed", false)).toBe("the person's own words");
    expect(sourceWords("model", "guessed", true)).toBe(
      "the twin's guess: an agent wrote it, not you",
    );
    expect(sourceWords("compaction", "guessed", true)).toContain("a model's summary");
    expect(sourceWords("import", "confirmed", true)).toBe("imported by you");
    expect(sourceWords("document", "confirmed", false)).toBe("from a document the person gave");
    expect(sourceWords("tool", "confirmed", true)).toBe("a tool's output");
    expect(sourceWords("user", "adopted", true)).toBe("found in a store folder: not confirmed");
    expect(sourceWords("external", "external", true)).toBe("someone else's words");
  });
});

describe("the acts' requests and outcomes", () => {
  it("builds a correction's keyed write from the line's facet and key, a list one entry a line", () => {
    expect(
      correctionOf({ facet: "people", label: "works_with", values: ["Lee"] }, " Kim \n"),
    ).toEqual({ fact: { facet: "people", key: "works_with", value: "Kim" } });
    expect(
      correctionOf(
        { facet: "expertise", label: "domains", values: ["a", "b"] },
        "releases\n\nci\n",
      ),
    ).toEqual({ fact: { facet: "expertise", key: "domains", value: ["releases", "ci"] } });
    expect(correctionOf({ facet: "people", label: "k", values: ["x"] }, "  ")).toBe(
      "type the right value first",
    );
    expect(correctionOf({ facet: null, label: "semantic", values: ["x"] }, "y")).toContain(
      "only a fact",
    );
  });

  it("writes a retire as the item's next version, retired, with no store reference", () => {
    const item = {
      id: "f-2",
      version: 3,
      status: "active",
      store_ref: { adapter: "fake", key: "f-2" },
      content: { facet: "people", key: "works_with", value: "Lee" },
      explanation: { rank: 1 },
    } as unknown as MemoryItem;
    const next = retiredVersion(item);
    expect(next).toMatchObject({ id: "f-2", version: 4, status: "retired", store_ref: null });
    expect("explanation" in next).toBe(false);
    expect(item.version).toBe(3);
  });

  it("refuses a retire when the item the plane returns now is not the version the screen showed (fix pass, 3)", () => {
    const item = (version: number) =>
      ({
        id: "f-2",
        version,
        status: "active",
        store_ref: null,
        content: { facet: "people", key: "works_with", value: "Lee" },
      }) as unknown as MemoryItem;
    const line = { itemId: "f-2", version: 1 };
    expect(retireOf(line, item(1))).toMatchObject({ version: 2, status: "retired" });
    const moved = retireOf(line, item(2));
    expect(moved).toBe(
      "not retired: f-2 changed since you read it (version 2 now, 1 shown); read the profile again",
    );
    expect(retireOf(line, null)).toBe(
      "not retired: the plane returned no item f-2 to you now; read the profile again",
    );
  });

  it("carries each outcome as the plane gave it: decision, rule, reason and event", () => {
    const event = (decision: string, policy_id: string, reason: string) => ({
      id: "e-1",
      decision,
      policy_id,
      reason,
    });
    expect(
      correctOutcome("f-2", {
        outcome: "superseded",
        message: "superseded: f-9 now holds the slot",
        event: event("allow", RULE, "x"),
        item: { id: "f-9" },
      } as unknown as TwinFactResponse),
    ).toEqual({
      act: "correct",
      itemId: "f-2",
      decision: "allow",
      policyId: RULE,
      reason: "superseded: f-9 now holds the slot",
      eventId: "e-1",
      madeId: "f-9",
    });
    // An unchanged value writes nothing and appends no event: a success with no rule to name.
    expect(
      correctOutcome("f-2", {
        outcome: "unchanged",
        message: "unchanged",
        event: null,
        item: null,
      } as unknown as TwinFactResponse),
    ).toMatchObject({ decision: "allow", policyId: "-", eventId: null });
    expect(
      retireOutcome("f-2", {
        item: { status: "retired", version: 4 },
        event: event("allow", RULE, "passes the person write rule"),
      } as unknown as WriteResponse).reason,
    ).toBe("retired: version 4 of f-2 is retired; passes the person write rule");
    expect(
      retireOutcome("f-2", {
        item: null,
        event: event("deny", "engram/write/owner", "only its owner"),
      } as unknown as WriteResponse),
    ).toMatchObject({ decision: "deny", policyId: "engram/write/owner", reason: "only its owner" });
    expect(
      confirmOutcome("g-1", {
        decision: "deny",
        message: "denied: nothing was written (engram/confirm/not-a-guess)",
        event: event("deny", "engram/confirm/not-a-guess", "no guess"),
        item: null,
      } as unknown as TwinConfirmResponse),
    ).toMatchObject({ decision: "deny", policyId: "engram/confirm/not-a-guess", madeId: null });
    expect(
      withholdOutcome("withhold", "f-1", {
        decision: "allow",
        withhold: null,
        event: event("allow", "engram/withhold/set", "withheld item f-1"),
      } as unknown as WithholdChangeResponse),
    ).toMatchObject({ act: "withhold", policyId: "engram/withhold/set", eventId: "e-1" });
  });

  it("asks each act in words naming the line, and says a retire cannot be undone", () => {
    const line = { label: "works_with", value: "Lee", itemId: "f-2" };
    expect(actQuestion("retire", line)).toContain("cannot be undone");
    expect(actQuestion("correct", line)).toContain("grants are not carried over");
    expect(actQuestion("confirm", line)).toContain("the twin's guess f-2 is retired");
    expect(actQuestion("withhold", line)).toContain("until you release it");
    expect(actQuestion("release", line)).toContain("reads it again");
  });
});
