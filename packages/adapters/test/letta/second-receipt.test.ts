// Card GV69, its review: the receipt of a second offboarding on Letta under
// erasure.mode shred. Letta's git keeps every version of an erased item, which
// a receipt states only of the items it names. Before the card a second run's
// receipt named none of the first's, and verified valid while the history
// held them. It names the first run now, so the history is read again and the
// receipt is unchecked, as the first one's is; so are the log's bytes, since
// the digest of the key the first run shredded can no longer be read.
import {
  type Actor,
  createPlane,
  envelopeText,
  erasureReceipt,
  keepChain,
  keepDigestKey,
  type MemoryItem,
  migrate,
  offboard,
  openSqlite,
  type PlaneDeps,
  type Policy,
  signErasureReceipt,
  useSealing,
  verifyErasureReceipt,
  wrappedKeyDigests,
} from "@engram/core";
import { beforeAll, expect, test } from "vitest";
import { fakeKeyProvider, seededBytes } from "../../../core/test/fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../../core/test/helpers/chain.ts";
import { createLettaAdapter } from "../../src/letta/index.ts";
import { sealLettaAdapter } from "../../src/letta/sealed.ts";
import { freshLettaRepo, id } from "./helpers.ts";

const ALICE = "person:alice";
const alice: Actor = {
  id: ALICE,
  level: "person",
  memberships: [ALICE, "team:core"],
  source: "user",
};
const at = (h: number) => `2026-12-28T${String(h).padStart(2, "0")}:00:00.000Z`;

const note = (n: number, scope = ALICE) =>
  ({
    id: id(n),
    class: "semantic",
    scope,
    owner: ALICE,
    content: `note ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: ALICE },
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

const policy = {
  id: "second-receipt",
  version: 1,
  write: (["person", "role", "team", "org"] as const).map((scope) => ({
    scope,
    allowed_sources: ["user"],
    confidence_floor: 0.5,
    forbidden_classes: [],
    requires_review: false,
  })),
  read: {
    matrix: [{ reader: "person", may_read: ["person", "role", "team", "org"] }],
    honour_grants: true,
  },
  retention: [],
  promotion: {
    episodic_to_semantic: { confirmations: 3, or_review: true },
    procedural: { replay_k: 4, replay_n: 5 },
  },
  lints: { enabled: [], thresholds: {} },
  erasure: { mode: "shred" },
  schema_version: 1,
} as Policy;

/** The repository the test offboards from, before its own time begins: its first commit and three memories. */
async function written() {
  const db = openSqlite(":memory:");
  migrate(db);
  keepChain(db, seededKeeper(69));
  const digest = keepDigestKey(db, { newKey: () => seededBytes("letta gv69")(32) });
  const keyProvider = fakeKeyProvider();
  useSealing(db, keyProvider, true);
  const adapter = sealLettaAdapter(await createLettaAdapter({ root: await freshLettaRepo() }), db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    digest,
    keyProvider,
    newId: () => id(900_000 + ++n),
  };
  const plane = createPlane(deps);
  for (const x of [note(1), note(2), note(3, "team:core")])
    expect((await plane.write(alice, x, at(1))).event.decision).toBe("allow");
  return { db, deps, adapter, digest, keyProvider };
}
let world: Awaited<ReturnType<typeof written>>;
beforeAll(async () => {
  world = await written();
});

test("a second offboarding's receipt is unchecked while Letta's history holds what the first erased", async () => {
  const signer = fixedSigner();
  const { db, deps, adapter, digest, keyProvider } = world;
  const run = async (h: number) => {
    const wrapped = wrappedKeyDigests(db, ALICE);
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(h));
    const statement = erasureReceipt(db, {
      begin: (report.events[0] as { seq: number }).seq,
      report: (report.events.at(-1) as { seq: number }).seq,
      at: at(9),
      policy,
      digest,
      adapter,
      storeIdentity: "letta:gv69",
      wrapped,
      verify: ed25519Check,
      trusted: [signer.key],
    });
    return verifyErasureReceipt(
      db,
      JSON.parse(envelopeText(signErasureReceipt(statement, signer))),
      {
        policy,
        trusted: [signer.key],
        verify: ed25519Check,
        keyProvider,
        stores: [{ name: adapter.name, adapter, identity: "letta:gv69" }],
        bytes: [{ name: "db-file", bytes: new Uint8Array(16) }],
      },
    );
  };
  const unchecked = (v: Awaited<ReturnType<typeof run>>) =>
    v.checks.filter((c) => c.status !== "ok").map((c) => [c.name, c.status]);
  const first = await run(2);
  expect(unchecked(first)).toEqual([["store:letta", "unchecked"]]);
  const second = await run(3);
  expect(second.verdict).toBe("unchecked");
  expect(unchecked(second)).toEqual([
    ["store:letta", "unchecked"],
    ["bytes", "unchecked"],
  ]);
  expect(second.checks.find((c) => c.name === "store:letta")?.detail).toContain(
    "its history of its own still holds 2 erased records",
  );
});
