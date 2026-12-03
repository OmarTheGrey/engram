// Card E9.3: the Knowledge screens' core calls on the real Plane over the
// fake adapter, with a scripted contradiction lint. A source's lineage shows
// a viewer the items derived from it that the read filter returns to it,
// their versions on events it may see, their supersession links between ids
// it is shown, and its own reads of each, never another member's; a
// conflict is an open contradiction finding with both sides as the read
// filter shows them; resolving one by supersede writes the earlier side's
// close through the gate in its queue slot and closes the finding.
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { itemById } from "../../../src/items.ts";
import { findingsOf, listFindings, UnknownFindingError } from "../../../src/plane/findings.ts";
import {
  lineageOf,
  listConflicts,
  listSources,
  resolveConflict,
  sourceLineage,
} from "../../../src/plane/knowledge.ts";
import { createPlane, InvalidCallError } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { reply, scriptedLintModel } from "../../fakes/lint-model.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const member = (name: string, memberships: string[], source: Actor["source"] = "user"): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source,
});
const omar = member("omar", ["team:platform"]);
const ada = member("ada", ["team:platform"]);
/** Neither member: reaches dana's grant only. */
const eve = member("eve", []);
const stranger = member("zed", []);
/** omar writing from a document he cites: kind document. */
const omarDoc: Actor = { ...omar, source: "document" };

const DOC = "docs/release-policy.md";
const hash = (n: number) => `sha256:${String(n).repeat(64)}`;
const from = (ref: string, n: number, actor = "person:omar") => ({
  kind: "document" as const,
  ref,
  hash: hash(n),
  actor,
});

const FRIDAY = "The release freeze starts on Friday.";
const THURSDAY = "The release freeze starts on Thursday.";
const later = (days: number) =>
  new Date(Date.parse(AT) + days * 86_400_000).toISOString().replace(".000Z", "Z");

/** The items of the workspace: the document's, ada's own note on it, another document's, a retired one. */
const A = item(1, {
  content: FRIDAY,
  provenance: from(DOC, 1),
  valid_from: "2026-10-01T00:00:00Z",
});
const B = item(2, {
  content: THURSDAY,
  provenance: from(DOC, 2),
  valid_from: "2026-10-10T00:00:00Z",
});
const ADA_NOTE = item(3, {
  scope: "person:ada",
  owner: "person:ada",
  content: "My own reading of the release policy.",
  provenance: from(DOC, 2, "person:ada"),
});
const OTHER = item(4, {
  content: "Deploys happen on Tuesdays.",
  provenance: from("docs/deploys.md", 3),
});
/** A revision whose lineage names A and ada's note: omar is shown only A of those. */
const REVISION = item(5, {
  content: "Hotfixes are exempt from the release freeze.",
  provenance: from(DOC, 2),
  valid_from: "2026-10-12T00:00:00Z",
  lineage: [id(1), id(3)],
});
const RETIRED = item(6, { content: "An old note on the freeze.", provenance: from(DOC, 1) });
/** omar's own note, granted to eve: what she reaches of the source. */
const GRANTED = item(7, {
  scope: "person:omar",
  content: "Ask omar before freezing.",
  provenance: from(DOC, 2),
  grants: [
    { to: "person:eve", class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
    { to: "person:sam", class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
  ],
});

const policy = (lints = ["contradiction"]): Policy =>
  testPolicy({ lints: { enabled: lints, thresholds: {} } });

/** The judge: Friday and Thursday contradict, every other pair is consistent. */
const judge = () =>
  scriptedLintModel((_lint, input) => {
    const pair = new Set([input.A, input.B]);
    return reply(pair.has(FRIDAY) && pair.has(THURSDAY) ? "contradiction" : "consistent");
  });

/** The workspace after its writes, reads and one lint of team:platform. */
async function workspace(over: { a?: Partial<MemoryItem>; lints?: string[] } = {}) {
  const base = fresh(policy(over.lints));
  const model = judge();
  const plane = createPlane({
    ...base.deps,
    lintModel: { call: model.call, model: "scripted/judge", seed: 1 },
  });
  const env = { ...base, plane };
  for (const [who, it] of [
    [omarDoc, { ...A, ...over.a }],
    [omarDoc, B],
    [member("ada", ["team:platform"], "document"), ADA_NOTE],
    [omarDoc, OTHER],
    [omarDoc, REVISION],
    [omarDoc, RETIRED],
    [omarDoc, GRANTED],
  ] as const) {
    const { event } = await plane.write(who, it as MemoryItem, AT);
    expect(event.decision, `${it.id} ${event.reason}`).toBe("allow");
  }
  const retired = await plane.write(omar, { ...RETIRED, version: 2, status: "retired" }, AT);
  expect(retired.event.decision).toBe("allow");
  const reads = {
    omar: await plane.read(omar, { text: "release freeze", at: AT }),
    ada: await plane.read(ada, { text: "release freeze", at: AT }),
    omarById: await plane.readById(omar, id(2), { at: AT }),
  };
  const report = await plane.lint(omar, AT, "team:platform", { recordRun: true });
  return { env, reads, report };
}

describe("listSources: what the viewer is shown cites", () => {
  test("a member is shown each ref its items cite, with their kinds, hashes and count", async () => {
    const { env } = await workspace();
    expect(listSources(env.deps, omar, AT)).toEqual([
      { ref: "docs/deploys.md", kinds: ["document"], hashes: [hash(3)], items: 1 },
      // A, B, the revision and omar's own note; not ada's note, not the retired one.
      { ref: DOC, kinds: ["document"], hashes: [hash(1), hash(2)], items: 4 },
    ]);
  });

  test("a grantee is shown the source of the one item its grant reaches; a stranger none", async () => {
    const { env } = await workspace();
    expect(listSources(env.deps, eve, AT)).toEqual([
      { ref: DOC, kinds: ["document"], hashes: [hash(2)], items: 1 },
    ]);
    expect(listSources(env.deps, stranger, AT)).toEqual([]);
  });
});

describe("sourceLineage: from a source to its items to the viewer's reads", () => {
  test("the items derived from the source, their versions, supersession and the viewer's own reads", async () => {
    const { env, reads } = await workspace();
    const lineage = sourceLineage(env.deps, omar, DOC, AT);
    expect(lineage.ref).toBe(DOC);
    expect(lineage.hashes).toEqual([hash(1), hash(2)]);
    expect(lineage.items.map((i) => i.item.id)).toEqual([id(1), id(7), id(2), id(5)]);
    const of = (n: number) => lineage.items.find((i) => i.item.id === id(n));
    // A: one version, superseded by the revision, returned by omar's read (not ada's).
    expect(of(1)?.versions.map((v) => [v.op, v.version, v.hash])).toEqual([["write", 1, hash(1)]]);
    expect(of(1)?.superseded_by).toEqual([id(5)]);
    const omarRank = (reads.omar.event.item_ids ?? []).indexOf(id(1)) + 1;
    expect(of(1)?.reads).toEqual([
      {
        event_id: reads.omar.event.id,
        seq: reads.omar.event.seq,
        ts: AT,
        rank: omarRank,
        by_id: false,
      },
    ]);
    // B: omar's search and his read by id; ada's read of it is never shown.
    expect(of(2)?.reads.map((r) => [r.event_id, r.by_id])).toEqual([
      [reads.omar.event.id, false],
      [reads.omarById.event.id, true],
    ]);
    const readIds = lineage.items.flatMap((i) => i.reads.map((r) => r.event_id));
    expect(readIds).not.toContain(reads.ada.event.id);
    // The revision names A and ada's note; omar is shown A only, with no count of the rest.
    expect(of(5)?.supersedes).toEqual([id(1)]);
    expect(of(5)?.item.lineage).toEqual([id(1)]);
    // Nothing of ada's note or the retired item anywhere in the answer.
    const text = JSON.stringify(lineage);
    for (const hidden of [ADA_NOTE.content, RETIRED.content, id(3), id(6)])
      expect(text).not.toContain(hidden);
  });

  test("ada is shown her own note and her own read, not omar's reads", async () => {
    const { env, reads } = await workspace();
    const lineage = sourceLineage(env.deps, ada, DOC, AT);
    expect(lineage.items.map((i) => i.item.id)).toContain(id(3));
    expect(lineage.items.map((i) => i.item.id)).not.toContain(id(7));
    const readIds = lineage.items.flatMap((i) => i.reads.map((r) => r.event_id));
    expect(new Set(readIds)).toEqual(new Set([reads.ada.event.id]));
    // ada is shown both ids the revision names.
    expect(lineage.items.find((i) => i.item.id === id(5))?.supersedes).toEqual([id(1), id(3)]);
  });

  test("a grantee is shown its granted item with the grants naming it only; a stranger nothing", async () => {
    const { env } = await workspace();
    const lineage = sourceLineage(env.deps, eve, DOC, AT);
    expect(lineage.items.map((i) => i.item.id)).toEqual([id(7)]);
    expect(lineage.items[0]?.item.grants.map((g) => g.to)).toEqual(["person:eve"]);
    expect(lineage.hashes).toEqual([hash(2)]);
    expect(JSON.stringify(lineage)).not.toContain("person:sam");
    expect(sourceLineage(env.deps, stranger, DOC, AT)).toEqual({ ref: DOC, hashes: [], items: [] });
  });

  test("a version is listed only where the viewer's events carry it (review finding E9.3-8)", async () => {
    const { env } = await workspace();
    const versions = (actor: Actor, n: number) =>
      sourceLineage(env.deps, actor, DOC, AT)
        .items.find((i) => i.item.id === id(n))
        ?.versions.map((v) => [v.op, v.version, v.actor, v.ref, v.hash]);
    // omar sees the write of his own note, in his person scope.
    expect(versions(omar, 7)).toEqual([["write", 1, "person:omar", DOC, hash(2)]]);
    // eve reads the note through a grant, but its write event is in person:omar, which she cannot see.
    expect(versions(eve, 7)).toEqual([]);
    // A team item's write is a team event: both members see it.
    expect(versions(ada, 1)).toEqual([["write", 1, "person:omar", DOC, hash(1)]]);
  });

  test("an unknown ref and a ref only items out of sight cite answer alike", async () => {
    const { env } = await workspace();
    const blank = (ref: string) => ({ ref, hashes: [], items: [] });
    expect(sourceLineage(env.deps, eve, "docs/deploys.md", AT)).toEqual(blank("docs/deploys.md"));
    expect(sourceLineage(env.deps, eve, "docs/never.md", AT)).toEqual(blank("docs/never.md"));
  });

  test("an item past its ttl leaves the lineage at once", async () => {
    const { env } = await workspace({ a: { ttl: 30 * 86_400 } });
    expect(sourceLineage(env.deps, omar, DOC, AT).items.map((i) => i.item.id)).toContain(id(1));
    const after = later(10);
    expect(sourceLineage(env.deps, omar, DOC, after).items.map((i) => i.item.id)).not.toContain(
      id(1),
    );
    // Its successor no longer names it as superseded by anything shown, and it names A only by id.
    const revision = sourceLineage(env.deps, omar, DOC, after).items.find(
      (i) => i.item.id === id(5),
    );
    expect(revision?.supersedes).toEqual([id(1)]);
  });

  test("lineageOf lists only the viewer's own reads, whatever events it is handed", async () => {
    const { env, reads } = await workspace();
    // The raw log, not the viewer's events: ada's read is in it, and still not listed for omar.
    const items = [A, B].map((i) => itemById(env.db, i.id) as MemoryItem);
    const lineage = lineageOf(omar, DOC, items, env.plane.events());
    const listed = lineage.items.flatMap((i) => i.reads.map((r) => r.event_id));
    expect(listed).toContain(reads.omar.event.id);
    expect(listed).not.toContain(reads.ada.event.id);
  });

  test("an empty ref, an invalid actor or time is refused", async () => {
    const { env } = await workspace();
    expect(() => sourceLineage(env.deps, omar, " ", AT)).toThrow(InvalidCallError);
    expect(() => sourceLineage(env.deps, { ...omar, id: "" }, DOC, AT)).toThrow(InvalidCallError);
    expect(() => listSources(env.deps, omar, "yesterday")).toThrow(InvalidCallError);
  });
});

describe("listConflicts and resolveConflict", () => {
  test("a member sees the conflict with both sides and L6's close; a non-member none", async () => {
    const { env, report } = await workspace();
    expect(report.findings.map((f) => [f.lint_id, f.item_id])).toEqual([["contradiction", id(2)]]);
    const [conflict, ...rest] = listConflicts(env.deps, omar, AT);
    expect(rest).toEqual([]);
    expect(conflict?.flagged).toEqual({
      item_id: id(2),
      item: expect.objectContaining({ content: THURSDAY }),
    });
    expect(conflict?.other).toEqual({
      item_id: id(1),
      item: expect.objectContaining({ content: FRIDAY }),
    });
    expect(conflict?.supersede).toMatchObject({
      item_id: id(1),
      action: "close",
      valid_to: B.valid_from,
    });
    expect(listConflicts(env.deps, eve, AT)).toEqual([]);
    expect(listConflicts(env.deps, stranger, AT)).toEqual([]);
  });

  test("supersede writes the earlier side's close through the gate, once, and closes the finding", async () => {
    const { env } = await workspace();
    const [conflict] = listConflicts(env.deps, omar, AT);
    const findingId = conflict?.finding.id as string;
    const logged = env.plane.events().length;
    const resolved = await resolveConflict(env.deps, omar, findingId, { kind: "supersede" }, AT);
    const added = env.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id])).toEqual([
      ["write", "allow", "person:omar", id(1)],
    ]);
    expect(resolved).toMatchObject({ finding_id: findingId, resolution: "supersede" });
    expect(resolved.proposal).toMatchObject({ item_id: id(1), action: "close" });
    expect(resolved.event.id).toBe(added[0]?.id);
    const closed = itemById(env.db, id(1));
    expect(closed).toMatchObject({ version: 2, valid_to: B.valid_from, status: "active" });
    // A close keeps the provenance: still the document's, by omar (card E2.15).
    expect(closed?.provenance).toMatchObject({ kind: "document", ref: DOC, hash: hash(1) });
    // The finding is answered by the close, and gone from both lists.
    expect(findingsOf(env.plane.events()).find((f) => f.id === findingId)).toMatchObject({
      state: "answered",
      closed_by: { event_id: added[0]?.id },
    });
    expect(listConflicts(env.deps, omar, AT)).toEqual([]);
    expect(listFindings(env.deps, omar, AT)).toEqual([]);
    // The close ended A's window, so the read filter withholds it and the answer shows no item.
    expect(resolved.item).toBeNull();
    expect(resolved.event.item).toBeUndefined();
    expect(sourceLineage(env.deps, omar, DOC, AT).items.map((i) => i.item.id)).not.toContain(id(1));
    // B is untouched.
    expect(itemById(env.db, id(2))).toMatchObject({ version: 1, valid_to: null });
  });

  test("under review in team scope, the held close keeps the earlier item's provenance, through its approval (review finding E9.3-1)", async () => {
    const { env } = await workspace();
    // The same log under a policy whose team rule requires review, as the Knowledge profile's does.
    const base = policy();
    const review: Policy = {
      ...base,
      write: base.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    };
    const deps = { ...env.deps, policy: review };
    const [conflict] = listConflicts(deps, ada, AT);
    const resolved = await resolveConflict(
      deps,
      ada,
      conflict?.finding.id as string,
      { kind: "supersede" },
      AT,
    );
    expect(resolved.event).toMatchObject({ op: "write", decision: "allow", actor: "person:ada" });
    expect(resolved.event.reason).toContain("provenance kept as item");
    const held = itemById(env.db, id(1));
    // Held for review, and still the document's, by omar: not ada's click at kind user.
    expect(held).toMatchObject({ status: "candidate", valid_to: B.valid_from });
    expect(held?.provenance).toMatchObject({
      kind: "document",
      actor: "person:omar",
      hash: hash(1),
    });
    // ben, a member who neither owns the item nor wrote the close, approves it:
    // active, closed, and still the document's, by omar.
    const ben = member("ben", ["team:platform"]);
    const approval = await createPlane(deps).promote(ben, id(1), "team:platform", AT, {
      review: true,
    });
    expect(approval.event).toMatchObject({ op: "promote", decision: "allow" });
    const approved = itemById(env.db, id(1));
    expect(approved).toMatchObject({ status: "active", valid_to: B.valid_from });
    expect(approved?.provenance).toMatchObject({ kind: "document", actor: "person:omar" });
  });

  test("a later write that moves the access time past the earlier side's ttl makes the resolve one stale deny", async () => {
    // A expires on 2026-10-27, after the listing at AT and before the queued write's time.
    const { env } = await workspace({ a: { ttl: 26 * 86_400 } });
    const [conflict] = listConflicts(env.deps, omar, AT);
    expect(conflict?.supersede).toMatchObject({ action: "close" });
    const logged = env.plane.events().length;
    const unrelated = env.plane.write(
      omarDoc,
      { ...OTHER, version: 2, content: "Deploys happen on Wednesdays." } as MemoryItem,
      later(5),
    );
    const resolve = resolveConflict(
      env.deps,
      omar,
      conflict?.finding.id as string,
      { kind: "supersede" },
      AT,
    );
    const [, resolved] = await Promise.all([unrelated, resolve]);
    expect(
      env.plane
        .events()
        .slice(logged)
        .map((e) => [e.decision, e.policy_id]),
    ).toEqual([
      ["allow", "test/write/team"],
      ["deny", "engram/finding/stale"],
    ]);
    expect(resolved.event.reason).toContain("is proposed to you any more");
    expect(resolved.proposal).toBeNull();
    expect(itemById(env.db, id(1))).toMatchObject({ version: 1, valid_to: null });
  });

  test("a close the gate denies answers its deny event with no proposal", async () => {
    const { env } = await workspace();
    // omar acting through a tool: the team rule does not allow source tool.
    const tool: Actor = { ...omar, source: "tool" };
    const [conflict] = listConflicts(env.deps, tool, AT);
    const resolved = await resolveConflict(
      env.deps,
      tool,
      conflict?.finding.id as string,
      { kind: "supersede" },
      AT,
    );
    expect(resolved.event).toMatchObject({ op: "write", decision: "deny", item_id: id(1) });
    expect(resolved.proposal).toBeNull();
    expect(itemById(env.db, id(1))).toMatchObject({ version: 1, valid_to: null });
    expect(listConflicts(env.deps, omar, AT)).toHaveLength(1);
  });

  test("a change to a side queued before the resolve makes it one stale deny, and nothing is written", async () => {
    const { env } = await workspace();
    const [conflict] = listConflicts(env.deps, omar, AT);
    const findingId = conflict?.finding.id as string;
    const logged = env.plane.events().length;
    const change = env.plane.write(
      ada,
      { ...A, version: 2, content: "The freeze starts on Friday noon." } as MemoryItem,
      AT,
    );
    const resolve = resolveConflict(env.deps, omar, findingId, { kind: "supersede" }, AT);
    const [, resolved] = await Promise.all([change, resolve]);
    const added = env.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.policy_id])).toEqual([
      ["write", "allow", "person:ada", "test/write/team"],
      ["write", "deny", "person:omar", "engram/finding/stale"],
    ]);
    expect(resolved.event.reason).toContain(`finding ${findingId} was closed (answered)`);
    expect(resolved.event.scope_to).toBe("team:platform");
    expect(itemById(env.db, id(1))).toMatchObject({ version: 2, valid_to: null });
  });

  test("an id that names no open finding the actor may see is refused alike, before the log is touched", async () => {
    const { env } = await workspace();
    const [conflict] = listConflicts(env.deps, omar, AT);
    const logged = env.plane.events().length;
    const refusal = async (actor: Actor, findingId: string) => {
      const e = await resolveConflict(env.deps, actor, findingId, { kind: "supersede" }, AT).catch(
        (x: unknown) => x,
      );
      expect(e).toBeInstanceOf(UnknownFindingError);
      return (e as Error).message.replace(findingId, "<id>");
    };
    const messages = new Set([
      await refusal(eve, conflict?.finding.id as string),
      await refusal(omar, id(424242)),
      await refusal(omar, id(1)),
    ]);
    expect(messages.size).toBe(1);
    expect(env.plane.events()).toHaveLength(logged);
  });

  test("an open finding that is no conflict, and a conflict L6 proposes no close for, are refused with no event", async () => {
    // A duplicate finding is not a conflict.
    const dup = await workspace({
      lints: ["duplicate", "contradiction"],
      a: { content: THURSDAY },
    });
    const duplicate = listFindings(dup.env.deps, omar, AT).find((f) => f.lint_id === "duplicate");
    expect(duplicate).toBeDefined();
    let logged = dup.env.plane.events().length;
    await expect(
      resolveConflict(dup.env.deps, omar, duplicate?.id as string, { kind: "supersede" }, AT),
    ).rejects.toThrow(/not a conflict between two items/);
    expect(dup.env.plane.events()).toHaveLength(logged);
    // Two sides starting at the same instant: L6 asks for review, so no close.
    const same = await workspace({ a: { valid_from: B.valid_from } });
    const [conflict] = listConflicts(same.env.deps, omar, AT);
    expect(conflict?.supersede).toMatchObject({ action: "review" });
    logged = same.env.plane.events().length;
    await expect(
      resolveConflict(
        same.env.deps,
        omar,
        conflict?.finding.id as string,
        { kind: "supersede" },
        AT,
      ),
    ).rejects.toThrow(/no close is proposed/);
    expect(same.env.plane.events()).toHaveLength(logged);
  });

  test("a side the read filter withholds is shown by id alone, with no proposal, and cannot be superseded", async () => {
    const { env } = await workspace({ a: { ttl: 30 * 86_400 } });
    const after = later(10);
    const [conflict] = listConflicts(env.deps, omar, after);
    expect(conflict?.other).toEqual({ item_id: id(1), item: null });
    expect(conflict?.supersede).toBeNull();
    expect(JSON.stringify(conflict)).not.toContain(FRIDAY);
    const logged = env.plane.events().length;
    await expect(
      resolveConflict(env.deps, omar, conflict?.finding.id as string, { kind: "supersede" }, after),
    ).rejects.toThrow(/not returned to you by the read filter/);
    expect(env.plane.events()).toHaveLength(logged);
  });

  test("an invalid id, resolution, actor or time is refused", async () => {
    const { env } = await workspace();
    const [conflict] = listConflicts(env.deps, omar, AT);
    const findingId = conflict?.finding.id as string;
    for (const [actor, fid, resolution, at] of [
      [omar, "not-an-id", { kind: "supersede" }, AT],
      [omar, findingId, { kind: "retire" }, AT],
      [omar, findingId, { kind: "supersede", extra: 1 }, AT],
      [{ ...omar, level: "boss" }, findingId, { kind: "supersede" }, AT],
      [omar, findingId, { kind: "supersede" }, "today"],
    ] as const)
      await expect(
        resolveConflict(env.deps, actor as Actor, fid, resolution as never, at),
      ).rejects.toThrow(InvalidCallError);
  });
});
