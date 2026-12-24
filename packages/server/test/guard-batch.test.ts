// Card GV6 on the served path: guards batched on a read snapshot
// (plane/batch.ts) through the attesting handle every served surface uses
// (attest.ts). Each guard's read event is recorded in that guard's own
// request context, so the side table attests each to its own requester,
// never to whichever request opened or filled the batch; and the attesting
// handle forwards the backend's snapshot, so the batch commits from it.
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  allEvents,
  batchStats,
  createPlane,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  type PlaneDeps,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type Attestation, attestations, attested, attestingDb } from "../src/attest.ts";

const NOW = "2026-11-02T09:00:00Z";
const id = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:x"],
  source: "user",
};
const lee: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", "team:x"],
  source: "user",
};

const note = (n: number): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "team:x",
    owner: dana.id,
    content: `the release freeze starts on day ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: dana.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

const by = (actor: string, subject: string): Attestation => ({
  surface: "http",
  method: "api_key",
  actor,
  issuer: null,
  subject,
});

describe("guards batched on the served path (card GV6)", () => {
  it("attests each guard's event to its own request, and commits the batch from the snapshot", async () => {
    const raw = openSqlite(":memory:");
    migrate(raw);
    const db = attestingDb(raw);
    expect(db.snapshot).toBeDefined();
    let n = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => id(900 + ++n),
      commit: { batch: { max_wait_ms: 5 } },
    };
    const plane = createPlane(deps);
    for (let i = 1; i <= 3; i++) await plane.write(dana, note(i), NOW);
    const [a, b] = await Promise.all([
      attested(by(dana.id, "key-dana"), () => plane.guard(dana, { question: "freeze", at: NOW })),
      attested(by(lee.id, "key-lee"), () => plane.guard(lee, { question: "release", at: NOW })),
    ]);
    expect(batchStats(deps)).toMatchObject({ batches: 1, committed: 2, redecided: 0 });
    const rows = attestations(raw);
    expect(rows.find((r) => r.event_id === a.decision_id)?.subject).toBe("key-dana");
    expect(rows.find((r) => r.event_id === b.decision_id)?.subject).toBe("key-lee");
    expect(allEvents(raw).filter((e) => e.op === "read")).toHaveLength(2);
  });
});
