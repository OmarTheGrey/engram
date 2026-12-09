// Card TW14: @engram/view's words for the owner's record of what was told to
// whom, which `engram twin disclosures` prints and the inspector's lanes
// draw. They arrange and word what the plane answered and decide nothing.
import type { DisclosedItem, DisclosureEntry, DisclosureRecord } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  admittedText,
  answerLines,
  DISCLOSURE_EMPTY,
  DISCLOSURE_NOTE,
  disclosureBadge,
  disclosureLanes,
  disclosureLines,
  entryHeadline,
  grantNowText,
  inferenceParts,
  toldText,
} from "../src/disclosures.ts";

const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const toSam = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};

const told = (n: number, over: Partial<DisclosedItem> = {}): DisclosedItem =>
  ({
    item_id: ID(n),
    version: 1,
    scope: "person:dana",
    class: "semantic",
    content: `note ${n}`,
    admitted_by: "grant",
    policy_id: "profile.twin/read/grants",
    grant: toSam,
    grant_now: "held",
    ...over,
  }) as DisclosedItem;

const entry = (over: Partial<DisclosureEntry>): DisclosureEntry =>
  ({
    kind: "read",
    read_id: ID(900),
    reader: "person:sam",
    at: "2026-11-20T09:00:00Z",
    outcome: "returned",
    verified: {
      status: "unattested",
      surface: null,
      method: null,
      delegated: false,
      source: null,
      source_basis: null,
      act: null,
    },
    items: [told(1)],
    ...over,
  }) as DisclosureEntry;

describe("fix pass of PR #298: the agent a reader's token names (card TW34)", () => {
  const verified = (act: string | null) => ({
    status: "attested" as const,
    surface: "http",
    method: "jwt",
    delegated: false,
    source: null,
    source_basis: null,
    act,
  });
  it("names the acting agent for the reader in the headline and the badge", () => {
    const e = entry({ verified: verified('{"sub":"agent:claude-code/sam"}') });
    expect(entryHeadline(e)).toBe("agent:claude-code/sam, for person:sam, read 1 of your items");
    expect(entryHeadline({ ...e, kind: "ask", outcome: "refused", items: [] })).toBe(
      "agent:claude-code/sam, for person:sam, asked your twin and was refused",
    );
    expect(disclosureBadge(e).label).toBe("token");
    expect(disclosureBadge(e).title).toContain(
      "the token names agent:claude-code/sam as the acting agent",
    );
    expect(
      disclosureLines({
        answered: true,
        reason: "r",
        owner: "person:dana",
        at: "2026-11-20T09:00:00Z",
        entries: [e],
      } as DisclosureRecord).join("\n"),
    ).toContain("agent:claude-code/sam, for person:sam");
  });
  it("names no agent without a claim, unattested, or for a row edited to hold a control character", () => {
    expect(entryHeadline(entry({ verified: verified(null) }))).toBe(
      "person:sam read 1 of your items",
    );
    const tampered = entry({ verified: verified('{"sub":"agent:sam\\u001b]0;pwned\\u0007"}') });
    expect(entryHeadline(tampered)).toBe("person:sam read 1 of your items");
    expect(disclosureBadge(tampered).title).not.toMatch(/[\p{Cc}\u202e]/u);
    expect(disclosureBadge(tampered).title).toContain("an act claim that cannot be shown");
    const bidi = entry({ verified: verified('{"sub":"agent:sam\u202eevil"}') });
    expect(entryHeadline(bidi)).toBe("person:sam read 1 of your items");
    expect(disclosureBadge(bidi).title).not.toContain("\u202e");
  });
});

describe("the owner's record, in words", () => {
  it("words how a reader was verified as the timeline does, and never names a credential", () => {
    expect(disclosureBadge(entry({})).label).toBe("unattested");
    const keyed = entry({
      verified: {
        status: "attested",
        surface: "http",
        method: "api_key",
        delegated: false,
        source: null,
        source_basis: null,
        act: null,
      },
    });
    expect(disclosureBadge(keyed).label).toBe("API key");
    expect(disclosureBadge(keyed).title).toContain("person:sam by API key");
    const agent = entry({
      verified: {
        status: "attested",
        surface: "http",
        method: "delegated",
        delegated: true,
        source: "model",
        source_basis: "delegated_content",
        act: null,
      },
    });
    expect(disclosureBadge(agent).label).toBe("delegated");
    const self = entry({
      verified: {
        status: "attested",
        surface: "http",
        method: "insecure_loopback",
        delegated: false,
        source: null,
        source_basis: null,
        act: null,
      },
    });
    expect(disclosureBadge(self).label).toBe("self-asserted");
  });

  it("says what admitted each item, whether the grant holds now, and what was told", () => {
    expect(admittedText(told(1))).toBe("by your grant to person:sam until 2027-03-01T00:00:00Z");
    expect(admittedText(told(1, { admitted_by: "membership", grant: null, grant_now: null }))).toBe(
      "by membership of person:dana",
    );
    expect(grantNowText(told(1))).toBe("still shared");
    expect(grantNowText(told(1, { grant_now: "removed" }))).toBe("grant removed since");
    expect(grantNowText(told(1, { grant_now: "ended" }))).toBe("grant ended since");
    expect(toldText("a\n  b")).toBe("a b");
    expect(toldText("x".repeat(200), 10)).toHaveLength(10);
    expect(toldText({ facet: "tone", key: "k", value: "v" })).toContain('"facet":"tone"');
  });

  it("heads each entry with who did what", () => {
    expect(entryHeadline(entry({}))).toBe("person:sam read 1 of your items");
    expect(
      entryHeadline(entry({ kind: "ask", outcome: "evidence", items: [told(1), told(2)] })),
    ).toBe("person:sam asked your twin and was given 2 of your items");
    expect(entryHeadline(entry({ kind: "ask", outcome: "refused", items: [] }))).toBe(
      "person:sam asked your twin and was refused",
    );
  });

  it("words a twin's answer (card TW17): its headline, its lane count and what it said, label first", () => {
    const said = entry({
      kind: "answer",
      outcome: "evidence",
      answer: {
        item_id: ID(950),
        path: "answer",
        text: "An AI twin of dana wrote this.\n\nDana's twin: <b>Fridays</b> [x].\u0007",
        cited_item_ids: [ID(1)],
        model: "scripted/scripted-1",
      },
    });
    const refusal = entry({
      kind: "answer",
      outcome: "refused",
      items: [],
      answer: {
        item_id: ID(951),
        path: "refusal",
        text: "An AI system sent this reply about dana.",
        cited_item_ids: [],
        model: null,
      },
    });
    expect(entryHeadline(said)).toBe(
      "your twin answered person:sam in prose, citing 1 of your items",
    );
    expect(entryHeadline(refusal)).toBe("your twin answered person:sam with its one refusal");
    expect(answerLines(said)).toEqual([
      `    said (prose by scripted/scripted-1; record ${ID(950)}):`,
      "      An AI twin of dana wrote this.",
      "",
      "      Dana's twin: <b>Fridays</b> [x].",
    ]);
    expect(answerLines(entry({}))).toEqual([]);
    const [lane] = disclosureLanes({ entries: [said, refusal] });
    expect(lane?.answers).toBe(2);
    const lines = disclosureLines({
      answered: true,
      reason: "r",
      owner: "person:dana",
      at: "2026-12-08T10:00:00Z",
      entries: [said],
    });
    expect(lines).toContain("      Dana's twin: <b>Fridays</b> [x].");
  });

  it("flags each sentence marked as inference, and names the mark under the answer (card TW17's review)", () => {
    const text =
      "Label.\n\nDana's twin: the freeze is on 20 December [x]. [inference] So she is relaxed.";
    expect(inferenceParts(text)).toEqual([
      { text: "Label.", inference: false },
      { text: "\n", inference: false },
      { text: "\n", inference: false },
      { text: "Dana's twin: the freeze is on 20 December [x]. ", inference: false },
      { text: "[inference] So she is relaxed.", inference: true },
    ]);
    const said = entry({
      kind: "answer",
      outcome: "evidence",
      answer: { item_id: ID(952), path: "answer", text, cited_item_ids: [ID(1)], model: "m/x" },
    });
    expect(answerLines(said).at(-1)).toBe(
      "      ([inference] marks a sentence no item of the evidence supports)",
    );
  });

  it("arranges the record as one lane per reader, the most recent first, each item told once", () => {
    const record: Pick<DisclosureRecord, "entries"> = {
      entries: [
        entry({ at: "2026-11-20T09:00:00Z", items: [told(1), told(2)] }),
        entry({
          reader: "person:lee",
          kind: "ask",
          outcome: "refused",
          items: [],
          at: "2026-11-21T09:00:00Z",
        }),
        entry({ at: "2026-11-22T09:00:00Z", items: [told(1, { grant_now: "removed" })] }),
      ],
    };
    const lanes = disclosureLanes(record);
    expect(lanes.map((l) => l.reader)).toEqual(["person:sam", "person:lee"]);
    const [sam, lee] = lanes;
    expect(sam?.reads).toBe(2);
    expect(sam?.first).toBe("2026-11-20T09:00:00Z");
    expect(sam?.last).toBe("2026-11-22T09:00:00Z");
    expect(sam?.told.map((t) => [t.item.item_id, t.times, t.at])).toEqual([
      [ID(1), 2, "2026-11-22T09:00:00Z"],
      [ID(2), 1, "2026-11-20T09:00:00Z"],
    ]);
    expect(sam?.stillShared).toBe(true);
    expect(sam?.grants).toEqual(["person:sam"]);
    expect(sam?.verified).toEqual(["unattested"]);
    expect(lee?.asks).toBe(1);
    expect(lee?.refused).toBe(1);
    expect(lee?.told).toEqual([]);
    expect(lee?.grants).toEqual([]);
    expect(lee?.stillShared).toBe(false);
  });

  it("prints the record's lines, and the refusal alone when it is not answered", () => {
    const lines = disclosureLines({
      answered: true,
      reason: "person:dana's record",
      owner: "person:dana",
      at: "2026-12-08T10:00:00Z",
      entries: [entry({})],
    });
    expect(lines[0]).toBe("person:dana's record");
    expect(lines[1]).toBe(`  ${DISCLOSURE_NOTE}`);
    expect(lines[2]).toContain("person:sam read 1 of your items (unattested; read");
    expect(lines[3]).toContain(`${ID(1)} v1 person:dana semantic, by your grant to person:sam`);
    expect(lines[3]).toContain("still shared: note 1");
    // An empty record says what it does not hold, never that nobody read anything (review F2).
    expect(
      disclosureLines({
        answered: true,
        reason: "r",
        owner: "person:dana",
        at: "2026-12-08T10:00:00Z",
        entries: [],
      })[2],
    ).toBe(`  ${DISCLOSURE_EMPTY}`);
    expect(DISCLOSURE_EMPTY).toContain("Reads by members of a shared scope are not listed.");
    expect(
      disclosureLines({
        answered: false,
        reason: "nothing",
        owner: "person:x",
        at: "2026-12-08T10:00:00Z",
        entries: [],
      }),
    ).toEqual(["nothing"]);
  });
});
