// Card TW43: @engram/view's layout of a twin's answer for the colleague who
// asked it, which the inspector's Ask a twin page and the terminal
// interface's twin ask screen both draw. It arranges what POST /twin/ask
// returned and the label card TW15's functions (@engram/tag, injected, since
// the view imports only the generated client's types) built from that same
// answer; it decides nothing, composes no label of its own, and lays the one
// refusal out the same whether nothing was shared or there is no such person.
import type { TwinAskResponse, TwinEvidence, TwinEvidenceItem } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  TRUST_WORDS,
  twinEvidenceAnswer,
  twinLabel,
  twinName,
  twinRefusalAnswer,
} from "../../tag/src/index.ts";
import {
  ASK_HASH,
  askHref,
  parseAskRoute,
  proseParts,
  TWIN_ASK_NOTE,
  type TwinLabelling,
  twinAnswerOf,
  twinAskView,
  twinProseOf,
} from "../src/twin-ask.ts";

const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const READ = ID(900);

/** TW15's own functions, as the inspector and the terminal inject them. */
const TW15: TwinLabelling = {
  answer: (e) => twinEvidenceAnswer(e as never),
  trustWords: TRUST_WORDS,
  name: (p) => twinName(p),
};

const item = (n: number, over: Partial<TwinEvidenceItem> = {}): TwinEvidenceItem =>
  ({
    item_id: ID(n),
    version: 1,
    scope: "person:dana",
    class: "semantic",
    kind: "user",
    standing: "confirmed",
    fact: null,
    content: `note ${n}`,
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    rank: n,
    score: { total: 1, components: {} },
    admitted_by: "grant",
    policy_id: "profile.twin/read/grants",
    grants_used: ["person:sam"],
    grant: {
      to: "person:sam",
      class: "semantic",
      mode: "read",
      expires: "2026-12-31T00:00:00.000Z",
    },
    ...over,
  }) as TwinEvidenceItem;

function evidence(person: string, items: TwinEvidenceItem[], read = READ): TwinEvidence {
  return {
    outcome: items.length === 0 ? "refused" : "evidence",
    person,
    asker: "person:sam",
    read_id: read,
    at: "2026-11-19T12:00:00.000Z",
    valid_at: "2026-11-19T12:00:00.000Z",
    disclosure: `Evidence from ${person}'s twin, read as person:sam: only what ${person} shared with person:sam or a membership of person:sam's admits. No model wrote it, and ${person} has not reviewed it.`,
    refusal:
      items.length === 0
        ? `${person}'s twin has nothing it may tell person:sam about this. It does not say whether nothing was shared with person:sam, nothing matches, or there is no such person. person:sam may ask ${person} directly.`
        : null,
    items,
  };
}

const response = (e: TwinEvidence, extra: Record<string, unknown> = {}): TwinAskResponse =>
  ({
    evidence: e,
    event: { id: e.read_id, op: "read", decision: "allow", reason: "r", policy_id: "p" },
    sync: null,
    policy: "profile.twin v1",
    ...extra,
  }) as unknown as TwinAskResponse;

describe("a twin's answer laid out for the colleague who asked", () => {
  it("puts card TW15's label first, then each cited item with the rule that admitted it", () => {
    const role = item(2, {
      scope: "role:release-manager",
      admitted_by: "membership",
      policy_id: "profile.twin/read/role",
      grant: null,
      grants_used: [],
      kind: "model",
      standing: "guessed",
      valid_to: "2027-01-01T00:00:00.000Z",
    });
    const v = twinAskView(response(evidence("person:dana", [item(1), role])), TW15, "When?");
    expect(v.outcome).toBe("evidence");
    // The label is TW15's own, word for word, never composed here.
    expect(v.label).toBe(twinLabel("evidence", "dana"));
    expect(v.label).toBe(
      twinEvidenceAnswer(evidence("person:dana", [item(1), role]) as never).label,
    );
    expect(v.heading).toBe("person:dana's twin, asked as person:sam: 2 items of evidence");
    expect(v.disclosure).toContain("No model wrote it");
    expect(v.refusal).toBeNull();
    expect(v.askPerson).toBeNull();
    expect(v.prose).toBeNull();
    expect(v.rows.map((r) => r.itemId)).toEqual([ID(1), ID(2)]);
    const [first, second] = v.rows;
    expect(first).toMatchObject({
      rank: 1,
      content: "note 1",
      trust: "stated",
      trustWords: "dana's own words",
      admitted: "by person:dana's grant to person:sam until 2026-12-31T00:00:00.000Z",
      policy_id: "profile.twin/read/grants",
      validity: "valid from 2026-11-01T00:00:00.000Z, no end",
    });
    expect(second).toMatchObject({
      trust: "guessed",
      trustWords: "a model's guess about dana, not dana's statement",
      admitted: "by membership of role:release-manager",
      policy_id: "profile.twin/read/role",
      validity: "valid from 2026-11-01T00:00:00.000Z to 2027-01-01T00:00:00.000Z",
    });
    expect(v.stamp).toBe(
      `stamp engram.twin.stamp/1: evidence, read ${READ}, cites 2 items, no model, not reviewed by person:dana`,
    );
  });

  it("shows a profile fact by its facet and key", () => {
    const fact = item(3, {
      fact: { facet: "preferences", key: "meetings" },
      content: { facet: "preferences", key: "meetings", value: "afternoons" },
    });
    const [row] = twinAskView(response(evidence("person:dana", [fact])), TW15, "q").rows;
    expect(row?.fact).toBe("preferences / meetings");
    expect(row?.content).toBe("afternoons");
  });

  it("lays out the one refusal the same for nothing shared and for no such person", () => {
    const shared = twinAskView(response(evidence("person:dana", [])), TW15, "salary");
    const nobody = twinAskView(response(evidence("person:nobody", [], ID(901))), TW15, "salary");
    expect(shared.outcome).toBe("refused");
    expect(shared.label).toBe(twinRefusalAnswer(evidence("person:dana", []) as never).label);
    expect(shared.rows).toEqual([]);
    expect(shared.disclosure).toBeNull();
    expect(shared.refusal).toContain("does not say whether");
    // From the refusal, ask the person: the same offer in both cases.
    expect(shared.askPerson).toEqual({ person: "person:dana", question: "salary" });
    const neutral = (v: unknown, person: string, name: string, read: string) =>
      JSON.stringify(v)
        .replaceAll(person, "<person>")
        .replaceAll(name, "<name>")
        .replaceAll(read, "<read>");
    expect(neutral(shared, "person:dana", "dana", READ)).toBe(
      neutral(nobody, "person:nobody", "nobody", ID(901)),
    );
  });

  it("never composes a label: it shows the one it was given, and none at all is no answer", () => {
    const e = evidence("person:dana", [item(1)]);
    const given: TwinLabelling = {
      ...TW15,
      answer: (p) => ({ ...TW15.answer(p), label: "the label as given" }),
    };
    expect(twinAskView(response(e), given, "q").label).toBe("the label as given");
    const hidden: TwinLabelling = { ...TW15, answer: (p) => ({ ...TW15.answer(p), label: null }) };
    expect(() => twinAskView(response(e), hidden, "q")).toThrow(/label/);
    // A label made for another read is not this answer's.
    const other: TwinLabelling = {
      ...TW15,
      answer: (p) => TW15.answer({ ...p, read_id: ID(999) }),
    };
    expect(() => twinAskView(response(e), other, "q")).toThrow(/read/);
  });

  it("takes the label the route carries, when it carries one (card TW17), over its own", () => {
    const e = evidence("person:dana", [item(1)]);
    const carried = { ...twinEvidenceAnswer(e as never), label: "the route's label" };
    let called = 0;
    const counting: TwinLabelling = {
      ...TW15,
      answer: (p) => {
        called += 1;
        return TW15.answer(p);
      },
    };
    const v = twinAskView(response(e, { answer: carried }), counting, "q");
    expect(v.label).toBe("the route's label");
    expect(called).toBe(0);
  });

  it("shows prose only from a responder's answer to this read, and never without its label", () => {
    const e = evidence("person:dana", [item(1)]);
    expect(twinProseOf(response(e))).toBeUndefined();
    const prose = {
      path: "answer",
      label: twinLabel("answer", "dana"),
      body: `Dana's twin: Dana prefers written standups [${ID(1)}].`,
      citations: [{ item_id: ID(1), trust: "stated" }],
      stamp: {
        format: "engram.twin.stamp/1",
        path: "answer",
        generated: true,
        model: "scripted/model",
        read_id: READ,
        cited_item_ids: [ID(1)],
        on_behalf_of: "person:dana",
        audience: "person:sam",
        owner_reviewed: false,
        labelled: true,
      },
    };
    const shown = twinAskView(response(e, { prose }), TW15, "q");
    expect(shown.prose).toEqual({
      label: prose.label,
      body: prose.body,
      cited: [ID(1)],
      model: "scripted/model",
      // Fix pass, finding 6: each cited id is a link to its evidence row.
      parts: [
        { text: "Dana's twin: Dana prefers written standups " },
        { cite: ID(1), rank: 1 },
        { text: "." },
      ],
    });
    // The evidence is still shown under its own label.
    expect(shown.label).toBe(twinLabel("evidence", "dana"));
    expect(
      twinAskView(response(e, { prose: { ...prose, label: null } }), TW15, "q").prose,
    ).toBeNull();
    const elsewhere = { ...prose, stamp: { ...prose.stamp, read_id: ID(999) } };
    expect(twinAskView(response(e, { prose: elsewhere }), TW15, "q").prose).toBeNull();
    // A refusal shows no prose, whatever came with it.
    expect(
      twinAskView(response(evidence("person:dana", []), { prose }), TW15, "q").prose,
    ).toBeNull();
  });

  // Card TW43's fix pass, finding 3 (the reviewer's cases V1, V2 and V3):
  // a label is shown only on the answer it was made for: its path matches
  // the outcome, it speaks for this person to this asker, and it cites only
  // the evidence this read returned. A carried label is held to the same.
  it("V1: refuses a label made on behalf of another person", () => {
    const e = evidence("person:dana", [item(1)]);
    const other: TwinLabelling = {
      ...TW15,
      answer: (p) => TW15.answer({ ...p, person: "person:lee" }),
    };
    expect(() => twinAskView(response(e), other, "q")).toThrow(/on behalf of person:lee/);
    const carried = twinEvidenceAnswer({ ...e, person: "person:lee" } as never);
    expect(() => twinAskView(response(e, { answer: carried }), TW15, "q")).toThrow(/on behalf/);
  });

  it("V2: refuses a label addressed to another asker", () => {
    const e = evidence("person:dana", [item(1)]);
    const other: TwinLabelling = {
      ...TW15,
      answer: (p) => TW15.answer({ ...p, asker: "person:kim" }),
    };
    expect(() => twinAskView(response(e), other, "q")).toThrow(/addressed to person:kim/);
  });

  it("V3: refuses a label whose path is not the answer's outcome", () => {
    const e = evidence("person:dana", [item(1)]);
    const refusal = twinRefusalAnswer({ ...e, refusal: "no", outcome: "refused" } as never);
    expect(() => twinAskView(response(e, { answer: refusal }), TW15, "q")).toThrow(/path/);
    const refused = evidence("person:dana", []);
    const evidenceLabel = {
      ...twinEvidenceAnswer(e as never),
      stamp: { ...twinEvidenceAnswer(e as never).stamp, cited_item_ids: [] },
    };
    expect(() => twinAskView(response(refused, { answer: evidenceLabel }), TW15, "q")).toThrow(
      /path/,
    );
  });

  it("refuses a label that cites an item this read did not return", () => {
    const e = evidence("person:dana", [item(1)]);
    const label = twinEvidenceAnswer(e as never);
    const stray = {
      ...label,
      citations: [...label.citations, { item_id: ID(7), trust: "stated" }],
      stamp: { ...label.stamp, cited_item_ids: [ID(1), ID(7)] },
    };
    expect(() => twinAskView(response(e, { answer: stray }), TW15, "q")).toThrow(/cites/);
  });

  it("twinAnswerOf is the one label every surface shows: the route's when carried, else TW15's", () => {
    const e = evidence("person:dana", [item(1)]);
    expect(twinAnswerOf(response(e), TW15).label).toBe(twinLabel("evidence", "dana"));
    const carried = { ...twinEvidenceAnswer(e as never), label: "carried" };
    expect(twinAnswerOf(response(e, { answer: carried }), TW15).label).toBe("carried");
  });

  it("card TW18's fix pass: an agent's release reads as released by the agent, never as the person's review", () => {
    const e = evidence("person:dana", [item(1)]);
    const answer = twinEvidenceAnswer(e as never);
    const released = {
      ...answer,
      stamp: { ...answer.stamp, owner_reviewed: false, review_ref: READ, review_by: "agent" },
    };
    expect(twinAskView(response(e, { answer: released }), TW15, "q").stamp).toContain(
      "released by person:dana's agent under delegated authority, not reviewed by person:dana",
    );
  });

  it("shows no prose bound to another person, asker, path or evidence", () => {
    const e = evidence("person:dana", [item(1)]);
    const stamp = {
      format: "engram.twin.stamp/1",
      path: "answer",
      generated: true,
      model: "scripted/model",
      read_id: READ,
      cited_item_ids: [ID(1)],
      on_behalf_of: "person:dana",
      audience: "person:sam",
      owner_reviewed: false,
      labelled: true,
    };
    const prose = {
      path: "answer",
      label: twinLabel("answer", "dana"),
      body: `Standups are written [${ID(1)}].`,
      citations: [{ item_id: ID(1), trust: "stated" }],
      stamp,
    };
    expect(twinAskView(response(e, { prose }), TW15, "q").prose).not.toBeNull();
    for (const bad of [
      { ...prose, stamp: { ...stamp, on_behalf_of: "person:lee" } },
      { ...prose, stamp: { ...stamp, audience: "person:kim" } },
      { ...prose, stamp: { ...stamp, path: "draft" } },
      { ...prose, stamp: { ...stamp, cited_item_ids: [ID(1), ID(7)] } },
    ])
      expect(twinAskView(response(e, { prose: bad }), TW15, "q").prose).toBeNull();
  });

  it("splits prose into text and citations of the evidence rows, leaving anything else as text", () => {
    const rows = [
      { itemId: ID(1), rank: 1 },
      { itemId: ID(2), rank: 2 },
    ];
    expect(proseParts(`A [${ID(1)}, ${ID(2)}] then [sic] and [${ID(9)}].`, rows)).toEqual([
      { text: "A " },
      { cite: ID(1), rank: 1 },
      { cite: ID(2), rank: 2 },
      { text: ` then [sic] and [${ID(9)}].` },
    ]);
  });

  it("carries content as it is: each surface escapes it for its own medium", () => {
    const hostile = item(4, { content: '<img src=x onerror="alert(1)"> ‮evil' });
    const [row] = twinAskView(response(evidence("person:dana", [hostile])), TW15, "q").rows;
    expect(row?.content).toBe('<img src=x onerror="alert(1)"> ‮evil');
  });

  it("names its page, and reads a person from it", () => {
    expect(ASK_HASH).toBe("#/ask");
    expect(askHref()).toBe("#/ask");
    expect(askHref("person:dana")).toBe("#/ask/person%3Adana");
    expect(parseAskRoute("#/ask")).toEqual({ person: null });
    expect(parseAskRoute("#/ask/person%3Adana")).toEqual({ person: "person:dana" });
    expect(parseAskRoute("#/askew")).toBeNull();
    expect(parseAskRoute("#/ask/%E0%A4%A")).toEqual({ person: null });
    expect(TWIN_ASK_NOTE).toContain("never recorded");
  });
});
