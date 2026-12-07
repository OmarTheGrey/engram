// Card TW13 (ADR 0063, decisions 6 and 8; ADR XXXX): ask the twin. A
// colleague's question about a person reads through Plane.read as the asker,
// never as the person, narrowed to the person's items, and answers with
// evidence (each kept item's id, scope, class, kind, validity and the rule or
// grant that admitted it, under a disclosure line) or with one refusal that
// is the same, in text, shape and the events the asker can see, whether the
// person shared nothing with the asker, holds nothing that matches, or does
// not exist. No model is called. Served, the route refuses an actor nobody
// verified (ADR 0042's waiver): packages/server/test/twin-ask.test.ts, since
// core's tests reach no other package (card TW5's review's lint rule).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import type { Adapter } from "../../../src/adapter.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent, currentItems } from "../../../src/events.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { readAskedOf, shownReadReason } from "../../../src/plane/read-reason.ts";
import {
  TWIN_ASK_WITHIN,
  type TwinAsk,
  twinAsksOf,
  twinDisclosure,
  twinEvidence,
  twinRefusal,
} from "../../../src/plane/twin.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const AT = "2026-12-06T10:00:00Z";
const WRITTEN = "2026-11-16T00:00:00Z";
const LIVE = "2027-03-01T00:00:00Z";
const ENDED = "2026-11-20T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const EVENT = /01990000-0000-7000-8000-0000009\d{5}/g;

const person = (name: string, memberships: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const DANA = person("dana", ["role:rm"]);
const SAM = person("sam");
const LEE = person("lee", ["role:rm"]);
const KIM = person("kim");
const FRED = person("fred");
const GIL = person("gil");

const grantTo = (to: string, expires = LIVE, cls: Grant["class"] = "semantic"): Grant => ({
  to,
  class: cls,
  mode: "read",
  expires,
});

function item(n: number, owner: Actor, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: owner.id,
    owner: owner.id,
    content: `deploy runbook note ${n}`,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: owner.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

/**
 * A planted item, as a log edited elsewhere would hold it (the twin profile
 * refuses it at the write), its record in the store as a store's would be.
 */
async function plant(
  db: ReturnType<typeof openSqlite>,
  adapter: Adapter,
  it: MemoryItem,
  n: number,
) {
  await adapter.write(it);
  appendEvent(db, {
    id: ID(800_000 + n),
    ts: WRITTEN,
    op: "write",
    item_id: it.id,
    actor: it.owner,
    scope_from: null,
    scope_to: it.scope,
    decision: "allow",
    reason: "planted",
    policy_id: "profile.twin/write/person",
    item: it,
    schema_version: 1,
  });
}

/**
 * The workspace every case reads: Dana shares two notes with Sam and keeps
 * one, holds a role note Lee reads by membership, and holds, granted to Sam,
 * a candidate, a retired note, a note whose grant ended, one whose grant is
 * of another class, and a model's guess (which carries no grant); Kim shares
 * a note with Sam; Fred holds notes he shared with no one; Gil's only grant
 * to Sam has ended; Lee holds a role note of his own.
 */
async function workspace() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const adapter = createFakeAdapter();
  const plane = createPlane({ db, adapter, policy: TWIN, newId: () => ID(900_000 + ++n) });
  const write = async (it: MemoryItem, as: Actor) => {
    const w = await plane.write(as, it, WRITTEN);
    expect(w.event.decision, w.event.reason).toBe("allow");
  };
  await write(item(1, DANA, { grants: [grantTo(SAM.id)] }), DANA);
  await write(
    item(2, DANA, { grants: [grantTo(SAM.id)], content: "deploy freeze on Fridays" }),
    DANA,
  );
  await write(item(3, DANA, { content: "deploy salary review, private" }), DANA);
  await write(item(4, DANA, { scope: "role:rm", content: "deploy checklist of the role" }), DANA);
  // A live grant on the owner's own candidate is refused at the write (card TW3), so it is planted.
  await plant(db, adapter, item(5, DANA, { status: "candidate", grants: [grantTo(SAM.id)] }), 5);
  await write(item(6, DANA, { grants: [grantTo(SAM.id, ENDED)] }), DANA);
  await plant(db, adapter, item(7, DANA, { grants: [grantTo(SAM.id, LIVE, "episodic")] }), 7);
  await write(
    item(8, DANA, {
      content: "deploy guess of the agent",
      provenance: { kind: "model", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    }),
    { ...DANA, source: "model" },
  );
  await plant(
    db,
    adapter,
    item(9, DANA, { grants: [grantTo(SAM.id)], content: "deploy retired note", status: "retired" }),
    9,
  );
  await write(item(10, KIM, { grants: [grantTo(SAM.id)], content: "deploy note of kim" }), KIM);
  await write(item(11, FRED), FRED);
  await write(item(12, GIL, { grants: [grantTo(SAM.id, ENDED)] }), GIL);
  await write(item(13, LEE, { scope: "role:rm", content: "deploy role note of lee" }), LEE);
  return { db, plane };
}

/** The asker's answer and the events it may see after it, its event ids and seqs made neutral and `who` named `<person>`. */
function seen(
  { db, plane }: { db: ReturnType<typeof openSqlite>; plane: Plane },
  asker: Actor,
  ask: TwinAsk,
  who: string,
) {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const events = visibleEvents(asker, plane.events(), {
    policy: TWIN,
    at: accessTime(db, AT),
    current: (id) => items.get(id),
  });
  const ids = new Map<string, string>();
  // The person is named only where the asker named it, in the answer; the
  // events are the log's, which the ask adds one read to that names no one.
  const asked = JSON.stringify(ask).replaceAll(who, "<person>");
  return JSON.parse(
    `{"ask":${asked},"events":${JSON.stringify(events)}}`
      .replace(/"seq":\d+/g, '"seq":0')
      .replace(EVENT, (id) => {
        if (!ids.has(id)) ids.set(id, `<event ${ids.size}>`);
        return ids.get(id) as string;
      }),
  );
}

const idsOf = (a: TwinAsk) => a.evidence.items.map((i) => i.item_id);

describe("ask the twin (card TW13)", () => {
  test("a grantee gets the granted items, each with its id and the grant that admitted it", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, SAM, DANA.id, "what is the deploy routine?", AT);
    expect(a.evidence.outcome).toBe("evidence");
    expect(a.evidence.refusal).toBeNull();
    expect(a.evidence.disclosure).toBe(twinDisclosure(DANA.id, SAM.id));
    expect(a.evidence.person).toBe(DANA.id);
    expect(a.evidence.asker).toBe(SAM.id);
    expect(idsOf(a).sort()).toEqual([ID(1), ID(2)]);
    for (const e of a.evidence.items) {
      expect(e.admitted_by).toBe("grant");
      expect(e.policy_id).toBe("profile.twin/read/grants");
      expect(e.grants_used).toEqual([`grants[0]:${SAM.id}`]);
      expect(e.grant).toEqual(grantTo(SAM.id));
      expect(e.scope).toBe(DANA.id);
      expect(e.class).toBe("semantic");
      expect(e.kind).toBe("user");
      expect(e.standing).toBe("confirmed");
      expect(e.valid_from).toBe("2026-11-01T00:00:00Z");
      expect(e.valid_to).toBeNull();
      expect(e.score.total).toBeGreaterThan(0);
    }
    // The evidence is what the read returned, under its read id; the event names exactly it.
    expect(a.evidence.read_id).toBe(a.event.id);
    expect(a.event.op).toBe("read");
    expect(a.event.actor).toBe(SAM.id);
    expect([...(a.event.item_ids ?? [])].sort()).toEqual([ID(1), ID(2)]);
    expect(a.event.reason).toMatch(/^returned 2 of 2 candidates; 0 filtered/);
    expect(a.event.reason).toMatch(/; narrowed by owner and admitted$/);
    // The question is never in the event.
    expect(JSON.stringify(a.event)).not.toContain("routine");
    // Exactly one event was appended, the read.
    expect(ws.plane.events().at(-1)?.id).toBe(a.event.id);
  });

  test("a co-member of a role scope gets the person's role items by membership, and no one else's", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, LEE, DANA.id, "deploy", AT);
    expect(idsOf(a)).toEqual([ID(4)]);
    const [e] = a.evidence.items;
    expect(e?.admitted_by).toBe("membership");
    expect(e?.grants_used).toEqual([]);
    expect(e?.grant).toBeNull();
    expect(e?.scope).toBe("role:rm");
    expect(e?.policy_id).toBe("profile.twin/read/person");
    // Lee's own role note is in the same scope and matches, and is not Dana's.
    expect(idsOf(a)).not.toContain(ID(13));
  });

  test("an item of another owner never appears, even when it is granted to the asker and matches", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, SAM, DANA.id, "deploy note of kim", AT);
    expect(idsOf(a)).not.toContain(ID(10));
    const kim = await twinEvidence(ws.plane, SAM, KIM.id, "deploy note of kim", AT);
    expect(idsOf(kim)).toEqual([ID(10)]);
  });

  test("the person reads their own twin as themself: everything active of theirs that matches", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, DANA, DANA.id, "deploy", AT);
    expect(idsOf(a).sort()).toEqual([ID(1), ID(2), ID(3), ID(4), ID(6), ID(7), ID(8)]);
    const guess = a.evidence.items.find((e) => e.item_id === ID(8));
    expect(guess?.kind).toBe("model");
    expect(guess?.standing).toBe("guessed");
    expect(guess?.admitted_by).toBe("membership");
  });

  test("not shared, nothing that matches, an ended grant, a grant of another class, and no such person answer alike", async () => {
    const cases: [string, Actor, string, string][] = [
      ["a person who shared nothing with the asker", SAM, FRED.id, "deploy"],
      ["a person whose only grant to the asker has ended", SAM, GIL.id, "deploy"],
      ["a person the log never held", SAM, "person:nobody", "deploy"],
      ["a person who holds nothing that matches", SAM, DANA.id, "zebra"],
      ["a person who never named the asker", KIM, FRED.id, "deploy"],
    ];
    const answers: Record<string, unknown> = {};
    for (const [name, asker, who, question] of cases) {
      const ws = await workspace();
      const a = await twinEvidence(ws.plane, asker, who, question, AT);
      expect(a.evidence.outcome, name).toBe("refused");
      expect(a.evidence.items, name).toEqual([]);
      expect(a.evidence.refusal, name).toBe(twinRefusal(who, asker.id));
      expect(a.event.item_ids, name).toEqual([]);
      expect(a.event.reason, name).toMatch(/^returned 0 of 0 candidates; 0 filtered/);
      answers[name] = seen(ws, asker, a, who);
    }
    // For one asker, every refusal is the same answer and the same events, word for word.
    const sams = cases.filter(([, asker]) => asker === SAM).map(([name]) => answers[name]);
    for (const other of sams.slice(1)) expect(other).toEqual(sams[0]);
  });

  test("a non-grantee, a candidate, a retired item, an ended grant, a grant of another class and a model's guess are never evidence", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, SAM, DANA.id, "deploy runbook note retired guess", AT);
    expect(idsOf(a).sort()).toEqual([ID(1), ID(2)]);
    const k = await twinEvidence(ws.plane, KIM, DANA.id, "deploy", AT);
    expect(k.evidence.outcome).toBe("refused");
  });

  test("a grantee's answer and events are the same whether the person holds items it may not read or not", async () => {
    const full = await workspace();
    const a = await twinEvidence(full.plane, SAM, DANA.id, "deploy", AT);
    // A log holding only what Sam reaches of Dana, written the same way.
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: TWIN,
      newId: () => ID(900_000 + ++n),
    });
    for (const it of [
      item(1, DANA, { grants: [grantTo(SAM.id)] }),
      item(2, DANA, { grants: [grantTo(SAM.id)], content: "deploy freeze on Fridays" }),
    ])
      await plane.write(DANA, it, WRITTEN);
    const b = await twinEvidence(plane, SAM, DANA.id, "deploy", AT);
    const blind = (x: TwinAsk) =>
      JSON.parse(
        JSON.stringify(x)
          .replace(/"seq":\d+/g, '"seq":0')
          .replace(EVENT, "<event>"),
      );
    expect(blind(a)).toEqual(blind(b));
  });

  test("the log names the person asked, evidence or refused, which the asker is never shown (review finding 1)", async () => {
    const ws = await workspace();
    const shared = await twinEvidence(ws.plane, SAM, DANA.id, "deploy", AT);
    const refused = await twinEvidence(ws.plane, SAM, FRED.id, "deploy", AT);
    const nobody = await twinEvidence(ws.plane, SAM, "person:nobody", "deploy", AT);
    const logged = (id: string) => ws.plane.events().find((e) => e.id === id);
    for (const [a, who] of [
      [shared, DANA.id],
      [refused, FRED.id],
      [nobody, "person:nobody"],
    ] as const) {
      const raw = logged(a.event.id);
      expect(raw?.reason).toMatch(new RegExp(`; narrowed by owner and admitted; asked of ${who}$`));
      expect(readAskedOf(raw as never)).toBe(who);
      // The asker's own answer and event never name it.
      expect(a.event.reason).not.toContain("asked of");
      expect(a.event.reason).toBe(shownReadReason(raw?.reason ?? ""));
      expect(JSON.stringify(a.event)).not.toContain("deploy");
    }
    // The events the asker can see carry no clause either.
    const items = new Map(currentItems(ws.db).map((i) => [i.id, i]));
    const shown = visibleEvents(SAM, ws.plane.events(), {
      policy: TWIN,
      at: accessTime(ws.db, AT),
      current: (id) => items.get(id),
    });
    expect(JSON.stringify(shown)).not.toContain("asked of");
    // Card TW14's projection: every ask of Fred, the refused one too, with the reason trimmed.
    expect(twinAsksOf(ws.plane.events(), FRED.id)).toEqual([
      {
        read_id: refused.event.id,
        asker: SAM.id,
        at: refused.event.ts,
        item_ids: [],
        reason: refused.event.reason,
      },
    ]);
    expect(twinAsksOf(ws.plane.events(), DANA.id).map((r) => r.item_ids.length)).toEqual([2]);
    expect(twinAsksOf(ws.plane.events(), KIM.id)).toEqual([]);
    // A plain read names no one.
    const plain = await ws.plane.read(SAM, { text: "deploy", at: AT });
    expect(readAskedOf(logged(plain.event.id) as never)).toBeNull();
  });

  test("the narrowing it reads with, and the calls it refuses before the log is touched", async () => {
    expect(TWIN_ASK_WITHIN(DANA.id)).toEqual({
      owner: DANA.id,
      origins: true,
      admitted: true,
      logOwner: true,
    });
    const ws = await workspace();
    const before = ws.plane.events().length;
    for (const [who, question] of [
      ["dana", "deploy"],
      ["role:rm", "deploy"],
      [DANA.id, ""],
      [DANA.id, "   "],
      [DANA.id, "?!"],
      [DANA.id, "x".repeat(2001)],
    ] as const)
      await expect(twinEvidence(ws.plane, SAM, who, question, AT)).rejects.toThrow(
        InvalidCallError,
      );
    await expect(
      twinEvidence(ws.plane, { id: "bad" } as Actor, DANA.id, "deploy", AT),
    ).rejects.toThrow(InvalidCallError);
    await expect(twinEvidence(ws.plane, SAM, DANA.id, "deploy", "yesterday")).rejects.toThrow(
      InvalidCallError,
    );
    expect(ws.plane.events()).toHaveLength(before);
  });

  test("with valid_at the validity windows are judged then, and the answer says so", async () => {
    const ws = await workspace();
    const a = await twinEvidence(ws.plane, SAM, DANA.id, "deploy", AT, {
      valid_at: "2026-10-01T00:00:00Z",
    });
    expect(a.evidence.outcome).toBe("refused");
    expect(a.evidence.valid_at).toBe("2026-10-01T00:00:00Z");
    const b = await twinEvidence(ws.plane, SAM, DANA.id, "deploy", AT);
    expect(b.evidence.valid_at).toBe(b.evidence.at);
  });
});
