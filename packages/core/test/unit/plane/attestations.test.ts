// Card TW4 (ADR 0066): whose act each event was. The projection joins the
// events visibleEvents shows a viewer to the side table event_attestations
// by seq: one entry per shown event, none for a hidden one; method and
// surface for every shown event's row; the issuer and subject of the
// viewer's own credential only, and never to a self-asserted viewer; an
// adoption's events withheld from anyone but the reader its row names; an
// event with no row unattested; the source only where the shown event states
// it or a decision fixes it.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { InvalidCallError } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, currentItems } from "../../../src/events.ts";
import { readAttestations } from "../../../src/log/chain.ts";
import {
  attestationsShownTo,
  attestedSource,
  eventAttestations,
} from "../../../src/plane/attestations.ts";
import { ADOPT_NARROWED_ID } from "../../../src/plane/commit.ts";
import { adoptStoreItems, createPlane } from "../../../src/plane.ts";
import type { MemoryEvent, Policy } from "../../../src/schema.ts";
import { MOVED_OUT_ID, visibleEvents } from "../../../src/visible.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const omar = {
  id: "person:omar",
  level: "person" as const,
  memberships: ["person:omar", "team:platform"],
  source: "user" as const,
};
const lee = {
  id: "person:lee",
  level: "person" as const,
  memberships: ["person:lee", "team:platform"],
  source: "user" as const,
};
const sam = {
  id: "person:sam",
  level: "person" as const,
  memberships: ["person:sam"],
  source: "user" as const,
};
const agent = {
  id: "agent:ci",
  level: "team" as const,
  memberships: ["team:platform"],
  source: "model" as const,
};

/** The test policy with import allowed everywhere, as adoption writes as source import. */
function importPolicy(): Policy {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
  };
}

function setup(policy: Policy = importPolicy()) {
  const db = openSqlite(":memory:");
  migrate(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const deps = { db, adapter, policy, newId: () => id(900_000 + ++n) };
  return { db, adapter, deps, plane: createPlane(deps) };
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

function viewOf(db: Db, policy: Policy) {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  return { policy, at: AT, current: (i: string) => items.get(i) };
}

const shownTo = (
  db: Db,
  policy: Policy,
  viewer: Parameters<typeof attestationsShownTo>[0],
  query?: Parameters<typeof attestationsShownTo>[4],
) => attestationsShownTo(viewer, allEvents(db), viewOf(db, policy), readAttestations(db), query);

describe("attestationsShownTo", () => {
  test("gives one entry per event visibleEvents shows, by seq, and none for a hidden one", async () => {
    const { db, deps, plane } = setup();
    const team = (await plane.write(omar, item(1), AT)).event;
    const own = (await plane.write(sam, item(2, { scope: "person:sam", owner: sam.id }), AT)).event;
    attest(db, team, { surface: "http", method: "api_key", actor: omar.id, subject: "k1" });
    attest(db, own, { surface: "http", method: "api_key", actor: sam.id, subject: "k2" });
    const shown = shownTo(db, deps.policy, lee);
    const visible = visibleEvents(lee, allEvents(db), viewOf(db, deps.policy));
    expect(shown.map((a) => [a.seq, a.event_id])).toEqual(visible.map((e) => [e.seq, e.id]));
    expect(shown.map((a) => a.seq)).toEqual([team.seq]);
    expect(JSON.stringify(shown)).not.toContain("k2");
  });

  test("marks an event with no row unattested, never a person's, with the source its write's note states", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    expect(shownTo(db, deps.policy, omar)).toEqual([
      {
        seq: written.seq,
        event_id: written.id,
        status: "unattested",
        surface: null,
        method: null,
        delegated: false,
        requester: null,
        own: false,
        issuer: null,
        subject: null,
        act: null,
        // The write's own note still states the source the plane recorded.
        source: "user",
        source_basis: "provenance",
      },
    ]);
  });

  test("shows method and surface to every viewer, and the credential's identifiers to its own actor only", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    attest(db, written, {
      surface: "http",
      method: "jwt",
      actor: omar.id,
      issuer: "https://issuer.example",
      subject: "sub-omar",
    });
    const [mine] = shownTo(db, deps.policy, omar);
    const [theirs] = shownTo(db, deps.policy, lee);
    expect(mine).toMatchObject({
      status: "attested",
      method: "jwt",
      surface: "http",
      requester: omar.id,
      own: true,
      issuer: "https://issuer.example",
      subject: "sub-omar",
    });
    expect(theirs).toMatchObject({
      status: "attested",
      method: "jwt",
      surface: "http",
      requester: omar.id,
      own: false,
      issuer: null,
      subject: null,
    });
    // A self-asserted viewer (the loopback waiver) is shown no identifier, its own or not.
    const [waived] = shownTo(db, deps.policy, omar, { credentials: false });
    expect(waived).toMatchObject({ own: true, issuer: null, subject: null, method: "jwt" });
  });

  test("card TW34: shows a token's act, the issuer's claim, to every viewer not self-asserted shown the row, and null without one", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    const act = '{"act":{"sub":"agent:orchestrator"},"sub":"agent:claude-code/omar"}';
    attest(db, written, {
      surface: "http",
      method: "jwt",
      actor: omar.id,
      issuer: "https://issuer.example",
      subject: "sub-omar",
      act,
    });
    const plain = (await plane.write(omar, item(2), AT)).event;
    attest(db, plain, { surface: "http", method: "api_key", actor: omar.id, subject: "k1" });
    const unattested = (await plane.write(omar, item(3), AT)).event;
    for (const viewer of [omar, lee]) {
      const shown = shownTo(db, deps.policy, viewer);
      expect(shown.find((a) => a.seq === written.seq)?.act, viewer.id).toBe(act);
      expect(shown.find((a) => a.seq === plain.seq)?.act).toBeNull();
      expect(shown.find((a) => a.seq === unattested.seq)?.act).toBeNull();
    }
    // Review of card TW34, S1, as the fix pass of PR #298 narrowed it: never
    // to a self-asserted viewer (the waiver), where anyone may claim any id.
    // The `acts` flag follows `credentials` unless the surface sets it.
    const waived = shownTo(db, deps.policy, omar, { credentials: false });
    expect(waived.find((a) => a.seq === written.seq)).toMatchObject({
      status: "attested",
      act: null,
    });
    expect(
      shownTo(db, deps.policy, omar, { acts: false }).find((a) => a.seq === written.seq)?.act,
    ).toBeNull();
    // An agent under the person's id (a model-sourced viewer, the MCP server's
    // content actor) and a delegate key (credentials false, acts true) see
    // whose agent acted, though never the credential's issuer or subject.
    const asModel = shownTo(db, deps.policy, { ...omar, source: "model" as const });
    expect(asModel.find((a) => a.seq === written.seq)).toMatchObject({
      status: "attested",
      issuer: null,
      subject: null,
      act,
    });
    const delegate = shownTo(db, deps.policy, omar, { credentials: false, acts: true });
    expect(delegate.find((a) => a.seq === written.seq)).toMatchObject({
      issuer: null,
      subject: null,
      act,
    });
  });

  test("tells a delegated act from a person's, with the source the decision fixes", async () => {
    const { db, deps, plane } = setup();
    const content = (await plane.write({ ...omar, source: "model" }, item(1), AT)).event;
    const person = (await plane.write(omar, item(2), AT)).event;
    attest(db, content, { surface: "http", method: "delegated", actor: omar.id, subject: "kd" });
    attest(db, person, { surface: "http", method: "api_key", actor: omar.id, subject: "kp" });
    const byId = new Map(shownTo(db, deps.policy, lee).map((a) => [a.seq, a]));
    expect(byId.get(content.seq)).toMatchObject({
      delegated: true,
      method: "delegated",
      source: "model",
      source_basis: "provenance",
    });
    expect(byId.get(person.seq)).toMatchObject({
      delegated: false,
      method: "api_key",
      source: "user",
      source_basis: "provenance",
    });
  });

  test("review of card TW4, finding 3: a model-sourced viewer, an agent under the person's id, is shown no credential identifier", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    attest(db, written, {
      surface: "http",
      method: "jwt",
      actor: omar.id,
      issuer: "https://issuer.example",
      subject: "sub-omar",
    });
    const [agentView] = shownTo(db, deps.policy, { ...omar, source: "model" });
    expect(agentView).toMatchObject({ own: true, method: "jwt", issuer: null, subject: null });
    // The person, as user, still sees their own credential's identifiers.
    expect(shownTo(db, deps.policy, omar)[0]).toMatchObject({ issuer: "https://issuer.example" });
  });

  test("withholds an adoption's events from anyone but the reader its row names", async () => {
    const { db, adapter, deps } = setup();
    await adapter.write(item(1, { scope: "team:platform" }));
    // Lee's read adopts omar's store: the events are omar's, the request lee's.
    const report = await adoptStoreItems(deps, omar, "team:platform", AT);
    expect(report.allowed).toBe(1);
    const [adopted] = allEvents(db);
    if (adopted === undefined) throw new Error("no adoption");
    expect(adopted.actor).toBe(omar.id);
    // Before any row: withheld to every viewer, the store's owner included.
    for (const viewer of [omar, lee, agent])
      expect(shownTo(db, deps.policy, viewer).map((a) => a.status)).toEqual(["withheld"]);
    attest(db, adopted, { surface: "http", method: "api_key", actor: lee.id, subject: "k-lee" });
    expect(shownTo(db, deps.policy, lee)[0]).toMatchObject({
      status: "attested",
      requester: lee.id,
      own: true,
      subject: "k-lee",
    });
    for (const viewer of [omar, agent]) {
      const [entry] = shownTo(db, deps.policy, viewer);
      expect(entry?.status).toBe("withheld");
      expect(JSON.stringify(entry)).not.toContain(lee.id);
      expect(JSON.stringify(entry)).not.toContain("api_key");
    }
  });

  test("withholds the owner's own adoption from another member the same way", async () => {
    const { db, adapter, deps } = setup();
    await adapter.write(item(1, { scope: "team:platform" }));
    await adoptStoreItems(deps, omar, "team:platform", AT);
    const [adopted] = allEvents(db);
    if (adopted === undefined) throw new Error("no adoption");
    attest(db, adopted, { surface: "http", method: "api_key", actor: omar.id, subject: "k-omar" });
    expect(shownTo(db, deps.policy, omar)[0]?.status).toBe("attested");
    expect(shownTo(db, deps.policy, lee)[0]?.status).toBe("withheld");
  });

  test("withholds a row naming neither the event's actor nor the viewer", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    attest(db, written, { surface: "http", method: "api_key", actor: "person:zed", subject: "kz" });
    expect(shownTo(db, deps.policy, lee)[0]?.status).toBe("withheld");
    expect(JSON.stringify(shownTo(db, deps.policy, lee))).not.toContain("person:zed");
  });

  test("reads a row whose event id is not the event's at that seq as no row", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    attest(
      db,
      { seq: written.seq, id: id(1) },
      { surface: "http", method: "api_key", actor: omar.id },
    );
    expect(shownTo(db, deps.policy, omar)[0]?.status).toBe("unattested");
  });

  test("shows a moved-out view's method and surface, and no source, which its fixed reason does not state", async () => {
    const { db, deps, plane } = setup();
    await plane.write(omar, item(1), AT);
    const moved = (await plane.write(omar, item(1, { scope: "person:omar", version: 2 }), AT))
      .event;
    attest(db, moved, { surface: "mcp_http", method: "api_key", actor: omar.id, subject: "k" });
    const shown = visibleEvents(lee, allEvents(db), viewOf(db, deps.policy));
    expect(shown.find((e) => e.seq === moved.seq)?.policy_id).toBe(MOVED_OUT_ID);
    expect(shownTo(db, deps.policy, lee).find((a) => a.seq === moved.seq)).toMatchObject({
      status: "attested",
      method: "api_key",
      surface: "mcp_http",
      own: false,
      subject: null,
      source: null,
      source_basis: null,
    });
  });

  test("answers a hidden seq, an absent seq and a page past the log alike: with nothing", async () => {
    const { db, deps, plane } = setup();
    const team = (await plane.write(omar, item(1), AT)).event;
    const hidden = (await plane.write(sam, item(2, { scope: "person:sam", owner: sam.id }), AT))
      .event;
    attest(db, hidden, { surface: "http", method: "api_key", actor: sam.id });
    expect(shownTo(db, deps.policy, lee, { seqs: [hidden.seq] })).toEqual([]);
    expect(shownTo(db, deps.policy, lee, { seqs: [99_999] })).toEqual([]);
    expect(shownTo(db, deps.policy, lee, { after: 99_999 })).toEqual([]);
    expect(
      shownTo(db, deps.policy, lee, { seqs: [team.seq, hidden.seq] }).map((a) => a.seq),
    ).toEqual([team.seq]);
    expect(shownTo(db, deps.policy, lee, { after: team.seq })).toEqual([]);
  });
});

describe("attestedSource", () => {
  const event = (over: Partial<MemoryEvent>): MemoryEvent => ({
    id: id(1),
    seq: 1,
    ts: AT,
    op: "write",
    item_id: id(2),
    actor: omar.id,
    scope_from: "team:platform",
    scope_to: "team:platform",
    decision: "allow",
    reason: "allowed",
    policy_id: "test/write/team",
    schema_version: 1,
    ...over,
  });
  const delegated = (surface: string) => ({ surface, method: "delegated" });

  test("reads a write's source from the note the plane set, whatever the row", () => {
    const e = event({
      reason: "allowed; provenance set by the plane: source model, actor person:omar",
    });
    expect(attestedSource(e, undefined)).toEqual({ source: "model", source_basis: "provenance" });
    expect(attestedSource(e, { surface: "http", method: "api_key" })).toEqual({
      source: "model",
      source_basis: "provenance",
    });
    expect(
      attestedSource(event({ reason: "allowed; provenance as claimed by the caller" }), undefined),
    ).toEqual({ source: null, source_basis: null });
    // The note is a write's: another op quoting the words states nothing.
    expect(
      attestedSource(
        event({ op: "retire", reason: "x; provenance set by the plane: source user" }),
        undefined,
      ),
    ).toEqual({ source: null, source_basis: null });
  });

  test("gives a delegated governance act the person's source and a delegated content act the model's", () => {
    expect(
      attestedSource(event({ op: "retire", reason: "swept" }), delegated("mcp_stdio")),
    ).toEqual({
      source: "user",
      source_basis: "delegated_governance",
    });
    for (const op of ["promote", "gate", "update"] as const)
      expect(attestedSource(event({ op, reason: "r" }), delegated("http"))).toEqual({
        source: "user",
        source_basis: "delegated_governance",
      });
    for (const op of ["read", "lint", "bypass_blocked"] as const)
      expect(attestedSource(event({ op, reason: "r" }), delegated("http"))).toEqual({
        source: "model",
        source_basis: "delegated_content",
      });
  });

  test("review of card TW4, finding 1: a refused or asked governance act states no source, delegated or not", () => {
    for (const surface of ["http", "mcp_stdio", "mcp_http"])
      for (const decision of ["deny", "ask"] as const)
        for (const op of ["promote", "gate", "update"] as const)
          expect(
            attestedSource(
              event({
                op,
                decision,
                policy_id: "engram/grant/source",
                reason: "person:dana is model-sourced; a grant change is the owner's own act",
              }),
              delegated(surface),
            ),
            `${surface} ${op} ${decision}`,
          ).toEqual({ source: null, source_basis: null });
  });

  test("review of card TW4, finding 2: no engram/adopt/* event made inside a delegated request states a source", () => {
    for (const policy_id of [
      "engram/adopt/withdrawn",
      "engram/adopt/narrowed",
      "engram/adopt/retract",
      "engram/adopt/erased",
    ])
      for (const surface of ["http", "mcp_stdio"])
        for (const op of ["update", "retire", "promote", "read"] as const)
          expect(
            attestedSource(event({ op, policy_id, reason: "r" }), delegated(surface)),
            `${policy_id} ${surface} ${op}`,
          ).toEqual({ source: null, source_basis: null });
  });

  test("states no source where the act's side cannot be told", () => {
    for (const op of ["retire", "evict"] as const)
      expect(attestedSource(event({ op, reason: "r" }), delegated("http"))).toEqual({
        source: null,
        source_basis: null,
      });
    expect(
      attestedSource(event({ op: "update", policy_id: ADOPT_NARROWED_ID }), delegated("http")),
    ).toEqual({ source: null, source_basis: null });
    expect(attestedSource(event({ op: "update" }), { surface: "http", method: "api_key" })).toEqual(
      {
        source: null,
        source_basis: null,
      },
    );
  });
});

describe("eventAttestations", () => {
  test("joins the log's rows at the read's access time, as the projection does", async () => {
    const { db, deps, plane } = setup();
    const written = (await plane.write(omar, item(1), AT)).event;
    attest(db, written, { surface: "http", method: "api_key", actor: omar.id, subject: "k" });
    expect(eventAttestations(deps, lee, AT)).toEqual(shownTo(db, deps.policy, lee));
    expect(eventAttestations(deps, omar, AT, { seqs: [written.seq] })[0]?.subject).toBe("k");
  });

  test("refuses an invalid actor, time, after or seqs with InvalidCallError", () => {
    const { deps } = setup();
    expect(() => eventAttestations(deps, { id: "nobody" } as never, AT)).toThrow(InvalidCallError);
    expect(() => eventAttestations(deps, lee, "yesterday")).toThrow(InvalidCallError);
    expect(() => eventAttestations(deps, lee, AT, { after: -2 })).toThrow(InvalidCallError);
    expect(() => eventAttestations(deps, lee, AT, { seqs: [1.5] })).toThrow(InvalidCallError);
  });

  test("appends no event", async () => {
    const { db, deps, plane } = setup();
    await plane.write(omar, item(1), AT);
    const before = allEvents(db).length;
    eventAttestations(deps, omar, AT);
    expect(allEvents(db).length).toBe(before);
  });
});
