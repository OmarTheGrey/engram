// Card TW14 (ADR 0063, decision 10; ADR 0034 decision 9 and ADR 0047
// decision 4, as card TW14 amends them): the owner's record of what was told
// to whom. A pure projection over the log of the reads by other actors that
// returned the owner's items: for each, who read, how that actor was
// verified, when, which of the owner's items and the rule or grant that
// admitted each; and every ask of the owner's twin (card TW13), evidence or
// refused. Nothing else of the read: never its reason, its counts, its other
// items, its scores or ranks, and never the question, which the log does not
// hold. The timeline is unchanged: a read is still shown on it to its maker
// only (`visibleEvents`; the property packages/core/test/property/
// visible-events.test.ts passes untouched).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, currentItems } from "../../../src/events.ts";
import {
  type DisclosureRecord,
  disclosures,
  twinAnswerEntries,
} from "../../../src/plane/disclosures.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { twinEvidence } from "../../../src/plane/twin.ts";
import { createPlane, offboard } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryEvent, MemoryItem } from "../../../src/schema.ts";
import { readShownToOwner, visibleEvents } from "../../../src/visible.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const WRITTEN = "2026-11-16T00:00:00Z";
const READ = "2026-11-20T09:00:00Z";
const AT = "2026-12-08T10:00:00Z";
const LIVE = "2027-03-01T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const MISSING = ID(777);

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
const DANAS_AGENT: Actor = { ...DANA, source: "model" };

const grantTo = (to: string, expires = LIVE): Grant => ({
  to,
  class: "semantic",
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

/** One row of the side table, as a served surface writes it inside the append. */
function attest(
  db: Db,
  event: Pick<MemoryEvent, "seq" | "id">,
  row: {
    surface: string;
    method: string;
    actor: string;
    issuer?: string;
    subject?: string;
    act?: string;
  },
) {
  db.prepare(
    "INSERT INTO event_attestations (seq, event_id, surface, method, actor, issuer, subject, act) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    event.seq,
    event.id,
    row.surface,
    row.method,
    row.actor,
    row.issuer ?? null,
    row.subject ?? null,
    row.act ?? null,
  );
}

/**
 * Dana shares two notes with Sam (1, 2) and keeps one (3); she holds a role
 * note (4) Lee reads by membership, granted to Sam too; Kim shares a note
 * with Sam (10); Lee holds a role note of his own (13).
 */
async function workspace() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const adapter = createFakeAdapter();
  const deps = { db, adapter, policy: TWIN, newId: () => ID(900_000 + ++n) };
  const plane = createPlane(deps);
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
  await write(
    item(4, DANA, {
      scope: "role:rm",
      content: "deploy checklist of the role",
      grants: [grantTo(SAM.id)],
    }),
    DANA,
  );
  await write(item(10, KIM, { grants: [grantTo(SAM.id)], content: "deploy note of kim" }), KIM);
  await write(item(13, LEE, { scope: "role:rm", content: "deploy role note of lee" }), LEE);
  return { db, deps, plane };
}

const recordOf = (deps: Parameters<typeof disclosures>[0], viewer: Actor, query = {}) =>
  disclosures(deps, viewer, AT, query);

const itemsOf = (r: DisclosureRecord) =>
  r.entries.flatMap((e) => e.items.map((i) => `${e.reader} ${i.item_id}`));

describe("the owner's record (card TW14)", () => {
  test("a grantee's read is in the owner's record: who, how verified, when, which items and which grant", async () => {
    const { db, deps, plane } = await workspace();
    const read = await plane.read(SAM, { text: "deploy", at: READ });
    const r = recordOf(deps, DANA);
    expect(r.answered).toBe(true);
    expect(r.owner).toBe(DANA.id);
    expect(r.entries).toHaveLength(1);
    const [e] = r.entries;
    expect(e?.kind).toBe("read");
    expect(e?.read_id).toBe(read.event.id);
    expect(e?.reader).toBe(SAM.id);
    expect(e?.at).toBe(READ);
    expect(e?.outcome).toBe("returned");
    // In process: no served surface verified Sam, and the record says so.
    expect(e?.verified).toEqual({
      status: "unattested",
      surface: null,
      method: null,
      delegated: false,
      source: null,
      source_basis: null,
      act: null,
    });
    // Dana's three items Sam's read returned, each with the grant that admitted it.
    expect(e?.items.map((i) => i.item_id).sort()).toEqual([ID(1), ID(2), ID(4)]);
    for (const i of e?.items ?? []) {
      expect(i.admitted_by).toBe("grant");
      expect(i.grant).toEqual(grantTo(SAM.id));
      expect(i.grant_now).toBe("held");
      expect(i.policy_id).toBe("profile.twin/read/grants");
      expect(i.version).toBe(1);
    }
    const two = e?.items.find((i) => i.item_id === ID(2));
    expect(two?.content).toBe("deploy freeze on Fridays");
    expect(two?.scope).toBe(DANA.id);
    expect(two?.class).toBe("semantic");

    // Over a served surface the record says how Sam was verified, never by
    // which credential: no requester, issuer or subject.
    attest(db, read.event, { surface: "http", method: "api_key", actor: SAM.id, subject: "k-sam" });
    const served = recordOf(deps, DANA).entries[0];
    expect(served?.verified).toEqual({
      status: "attested",
      surface: "http",
      method: "api_key",
      delegated: false,
      source: null,
      source_basis: null,
      act: null,
    });
    expect(JSON.stringify(recordOf(deps, DANA))).not.toContain("k-sam");
  });

  test("fix pass of PR #298: a token's act claim names the agent that read for its person, never to a self-asserted owner", async () => {
    const { db, deps, plane } = await workspace();
    const read = await plane.read(SAM, { text: "deploy", at: READ });
    const act = '{"sub":"agent:claude-code/sam"}';
    attest(db, read.event, {
      surface: "http",
      method: "jwt",
      actor: SAM.id,
      issuer: "https://issuer.example",
      subject: "sub-sam",
      act,
    });
    const [e] = recordOf(deps, DANA).entries;
    expect(e?.verified).toEqual({
      status: "attested",
      surface: "http",
      method: "jwt",
      delegated: false,
      source: null,
      source_basis: null,
      act,
    });
    // Never the credential: the issuer and subject stay out.
    const text = JSON.stringify(recordOf(deps, DANA));
    expect(text).not.toContain("sub-sam");
    expect(text).not.toContain("issuer.example");
    // A self-asserted owner (the loopback waiver) is shown no act.
    expect(recordOf(deps, DANA, { acts: false }).entries[0]?.verified.act).toBeNull();
  });

  test("nothing of the read beyond that: no reason, counts, other items, scores, ranks or question", async () => {
    const { deps, plane } = await workspace();
    const read = await plane.read(SAM, { text: "deploy salary weekend", at: READ });
    // Sam's read returned Kim's note too, which is none of Dana's business.
    expect(read.event.item_ids).toContain(ID(10));
    const text = JSON.stringify(recordOf(deps, DANA));
    expect(text).not.toContain(ID(10));
    expect(text).not.toContain(read.event.reason);
    expect(text).not.toContain("candidates");
    expect(text).not.toContain("filtered");
    expect(text).not.toContain("score");
    expect(text).not.toContain("rank");
    expect(text).not.toContain("weekend");
    expect(text).not.toContain("salary");
    // Dana's kept note was not returned to Sam, so it is not in her record.
    expect(text).not.toContain(ID(3));
    const [e] = recordOf(deps, DANA).entries;
    expect(Object.keys(e ?? {}).sort()).toEqual([
      "at",
      "items",
      "kind",
      "outcome",
      "read_id",
      "reader",
      "verified",
    ]);
    expect(Object.keys(e?.items[0] ?? {}).sort()).toEqual([
      "admitted_by",
      "class",
      "content",
      "grant",
      "grant_now",
      "item_id",
      "policy_id",
      "scope",
      "version",
    ]);
  });

  test("the owner's own reads, and reads by her own id under another source, are not in it", async () => {
    const { deps, plane } = await workspace();
    await plane.read(DANA, { text: "deploy", at: READ });
    await plane.read(DANAS_AGENT, { text: "deploy", at: READ });
    await plane.read({ ...DANA, id: "import:person:dana" }, { text: "deploy", at: READ });
    expect(recordOf(deps, DANA).entries).toEqual([]);
  });

  test("a membership read of a shared scope is not shown; only a grant's, so co-members are not watched", async () => {
    const { deps, plane } = await workspace();
    const lee = await plane.read(LEE, { text: "deploy", at: READ });
    // Lee's read returned Dana's role note by membership of role:rm.
    expect(lee.event.item_ids).toContain(ID(4));
    expect(recordOf(deps, DANA).entries).toEqual([]);
  });

  test("Sam's record holds nothing of Dana's, and a third member sees nothing of hers", async () => {
    const { deps, plane } = await workspace();
    await plane.read(SAM, { text: "deploy", at: READ });
    await plane.read(LEE, { text: "deploy", at: READ });
    expect(recordOf(deps, SAM).entries).toEqual([]);
    const lee = recordOf(deps, LEE);
    expect(lee.answered).toBe(true);
    expect(lee.entries).toEqual([]);
    expect(JSON.stringify(lee)).not.toContain(SAM.id);
    // Kim's record shows Sam's read of Kim's note, and nothing of Dana's.
    const kim = recordOf(deps, KIM);
    expect(itemsOf(kim)).toEqual([`${SAM.id} ${ID(10)}`]);
  });

  test("every ask of the owner's twin is in it, evidence with its items and rules, or refused; never the question", async () => {
    const { deps, plane } = await workspace();
    const sam = await twinEvidence(plane, SAM, DANA.id, "what is the deploy freeze?", READ);
    const lee = await twinEvidence(plane, LEE, DANA.id, "the role checklist", READ);
    const kim = await twinEvidence(plane, KIM, DANA.id, "anything about payroll?", READ);
    const r = recordOf(deps, DANA);
    expect(r.entries.map((e) => [e.kind, e.reader, e.outcome, e.read_id])).toEqual([
      ["ask", SAM.id, "evidence", sam.evidence.read_id],
      ["ask", LEE.id, "evidence", lee.evidence.read_id],
      ["ask", KIM.id, "refused", kim.evidence.read_id],
    ]);
    // An ask is addressed to the person, so its membership items are shown too.
    const leeItems = r.entries[1]?.items ?? [];
    expect(leeItems.map((i) => [i.item_id, i.admitted_by, i.grant])).toEqual([
      [ID(4), "membership", null],
    ]);
    expect(r.entries[0]?.items.every((i) => i.admitted_by === "grant")).toBe(true);
    expect(r.entries[2]?.items).toEqual([]);
    const text = JSON.stringify(r);
    for (const word of ["freeze?", 'checklist"', "payroll"]) expect(text).not.toContain(word);
    // An ask of someone else is not Dana's.
    await twinEvidence(plane, SAM, KIM.id, "deploy note", READ);
    expect(recordOf(deps, DANA).entries).toHaveLength(3);
  });

  test("the grant as it stood when read, and whether it holds now", async () => {
    const { deps, plane } = await workspace();
    await plane.read(SAM, { text: "deploy", at: READ });
    const removed = await plane.changeGrants(DANA, ID(1), { remove: [grantTo(SAM.id)] }, READ);
    expect(removed.event.decision, removed.event.reason).toBe("allow");
    const items = recordOf(deps, DANA).entries[0]?.items ?? [];
    expect(items.find((i) => i.item_id === ID(1))?.grant_now).toBe("removed");
    expect(items.find((i) => i.item_id === ID(1))?.grant).toEqual(grantTo(SAM.id));
    expect(items.find((i) => i.item_id === ID(2))?.grant_now).toBe("held");
    // Past the grant's expiry it has ended.
    const later = disclosures(deps, DANA, "2027-04-01T00:00:00Z").entries[0]?.items ?? [];
    expect(later.find((i) => i.item_id === ID(2))?.grant_now).toBe("ended");
  });

  test("the grant that admitted the reader is the reader's own, where the item carries another before it (review F1)", async () => {
    const { deps, plane } = await workspace();
    const ALEX = person("alex");
    // Dana's note shared first with Alex, then with Sam: Sam's grant is the item's second.
    const w = await plane.write(
      DANA,
      item(20, DANA, { grants: [grantTo(ALEX.id), grantTo(SAM.id)], content: "two readers note" }),
      WRITTEN,
    );
    expect(w.event.decision, w.event.reason).toBe("allow");
    const read = await plane.read(SAM, { text: "two readers", at: READ });
    expect(read.event.item_ids).toContain(ID(20));
    const told = () =>
      recordOf(deps, DANA)
        .entries.flatMap((e) => e.items)
        .find((i) => i.item_id === ID(20));
    expect(told()?.grant).toEqual(grantTo(SAM.id));
    expect(told()?.grant_now).toBe("held");
    // Removing Alex's grant leaves Sam's held.
    const alex = await plane.changeGrants(DANA, ID(20), { remove: [grantTo(ALEX.id)] }, READ);
    expect(alex.event.decision, alex.event.reason).toBe("allow");
    expect(told()?.grant).toEqual(grantTo(SAM.id));
    expect(told()?.grant_now).toBe("held");
    // Removing Sam's grant says so.
    const sam = await plane.changeGrants(DANA, ID(20), { remove: [grantTo(SAM.id)] }, READ);
    expect(sam.event.decision, sam.event.reason).toBe("allow");
    expect(told()?.grant_now).toBe("removed");
  });

  test("an item erased at offboarding leaves no row, not even its id; a handed-over item is its successor's from then on", async () => {
    const { deps, plane } = await workspace();
    const before = await plane.read(SAM, { text: "deploy", at: READ });
    await twinEvidence(plane, SAM, DANA.id, "deploy", READ);
    const report = await offboard(
      deps,
      DANA,
      { person: DANA.id, roles: [{ scope: "role:rm", successor: LEE.id }] },
      "2026-11-25T00:00:00Z",
    );
    expect(report.decision, report.reason).toBe("allow");
    // Dana's person notes are erased; her record keeps none of their ids,
    // and the role note, now Lee's, is no longer hers.
    const dana = JSON.stringify(recordOf(deps, DANA));
    for (const n of [1, 2, 3, 4]) expect(dana).not.toContain(ID(n));
    // The read before the handover is nobody's: Lee was not its owner then.
    expect(JSON.stringify(recordOf(deps, LEE))).not.toContain(before.event.id);
    // The read event still names the erased ids in the log; the record does not.
    expect(allEvents(deps.db).find((e) => e.id === before.event.id)?.item_ids).toContain(ID(1));
    // Sam reads the role note again through the grant it kept: Lee's record now.
    const after = await plane.read(SAM, { text: "checklist", at: "2026-11-26T00:00:00Z" });
    expect(after.event.item_ids).toContain(ID(4));
    const lee = recordOf(deps, LEE);
    expect(lee.entries.map((e) => e.read_id)).toEqual([after.event.id]);
    expect(itemsOf(lee)).toEqual([`${SAM.id} ${ID(4)}`]);
  });

  test("the timeline is unchanged: a read is shown to its maker only, and the record appends nothing", async () => {
    const { db, deps, plane } = await workspace();
    const read = await plane.read(SAM, { text: "deploy", at: READ });
    const items = new Map(currentItems(db).map((i) => [i.id, i]));
    const view = { policy: TWIN, at: accessTime(db, AT), current: (id: string) => items.get(id) };
    const timelines = () =>
      [DANA, SAM, LEE, KIM, DANAS_AGENT].map((v) => visibleEvents(v, allEvents(db), view));
    const before = timelines();
    const count = allEvents(db).length;
    recordOf(deps, DANA);
    recordOf(deps, SAM);
    expect(allEvents(db).length).toBe(count);
    expect(timelines()).toEqual(before);
    const [dana, sam] = before;
    expect(dana?.map((e) => e.id)).not.toContain(read.event.id);
    expect(sam?.map((e) => e.id)).toContain(read.event.id);
  });

  test("viewing the record is the owner's own read: from her own person context only, her agent included", async () => {
    const { deps, plane } = await workspace();
    await plane.read(SAM, { text: "deploy", at: READ });
    expect(itemsOf(recordOf(deps, DANAS_AGENT))).toEqual(itemsOf(recordOf(deps, DANA)));
    // A role context under her id, and an actor not a member of its own scope, are answered nothing.
    const role: Actor = { id: DANA.id, level: "role", memberships: ["role:rm"], source: "user" };
    const outside: Actor = { ...DANA, memberships: ["role:rm"] };
    for (const viewer of [role, outside]) {
      const r = recordOf(deps, viewer);
      expect(r.answered).toBe(false);
      expect(r.entries).toEqual([]);
    }
    expect(recordOf(deps, role)).toEqual(recordOf(deps, outside));
  });

  test("one item's record: a denied id and an unknown id answer alike", async () => {
    const { deps, plane } = await workspace();
    await plane.read(SAM, { text: "deploy", at: READ });
    const one = recordOf(deps, DANA, { item_id: ID(2) });
    expect(itemsOf(one)).toEqual([`${SAM.id} ${ID(2)}`]);
    const same = (r: DisclosureRecord, id: string) => JSON.stringify(r).replaceAll(id, "<asked>");
    for (const viewer of [DANA, SAM, LEE]) {
      const unknown = same(recordOf(deps, viewer, { item_id: MISSING }), MISSING);
      // Kim's note is not Dana's or Lee's; Dana's kept note was told no one.
      for (const hidden of [ID(10), ID(3), ID(13)])
        expect(same(recordOf(deps, viewer, { item_id: hidden }), hidden), viewer.id).toBe(unknown);
    }
    expect(() => recordOf(deps, DANA, { item_id: "not an id" })).toThrow(InvalidCallError);
    expect(() => disclosures(deps, DANA, "yesterday")).toThrow(InvalidCallError);
  });

  test("the rule in visible.ts names what of a read its items' owner may see", async () => {
    const { db, plane } = await workspace();
    const read = await plane.read(SAM, { text: "deploy", at: READ });
    const event = allEvents(db).find((e) => e.id === read.event.id) as MemoryEvent;
    // Each item's owner when read: Kim's note is Kim's.
    const ownerOf = (id: string) => (id === ID(10) ? KIM.id : DANA.id);
    const shown = readShownToOwner(DANA.id, event, read.explanations, ownerOf);
    expect(shown).toEqual({
      read_id: read.event.id,
      reader: SAM.id,
      at: READ,
      asked: false,
      items: read.explanations
        .filter((x) => x.item_id !== ID(10))
        .map((x) => ({ item_id: x.item_id, policy_id: x.policy_id, grants_used: x.grants_used })),
    });
    // Its maker, an owner none of whose items it returned, and any other op get nothing.
    expect(readShownToOwner(SAM.id, event, read.explanations, () => SAM.id)).toBeNull();
    expect(readShownToOwner(LEE.id, event, read.explanations, () => DANA.id)).toBeNull();
    const write = allEvents(db).find((e) => e.op === "write") as MemoryEvent;
    expect(readShownToOwner(DANA.id, write, [], () => DANA.id)).toBeNull();
  });

  test("card TW17's answers join the record at twinAnswerEntries, which gives none while no answer is recorded (plane/twin-answer.test.ts records them)", async () => {
    const { db, plane } = await workspace();
    await twinEvidence(plane, SAM, DANA.id, "deploy", READ);
    expect(twinAnswerEntries(allEvents(db), DANA.id)).toEqual([]);
  });
});
