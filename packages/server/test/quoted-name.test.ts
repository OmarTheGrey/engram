// Card GV72's review, its first finding, as it was made: on a server that takes
// its callers' word for who they are, someone writes a name no call takes into
// an item's content, then asks for that person's export. The name is quoted
// there and is nobody's, so the export is refused as any such id is; before,
// it was given, recorded, and the log failed verification from then on. On
// SQLite and embedded Postgres, under the waiver and in process.
import { createFakeAdapter } from "@engram/adapters";
import {
  allEvents,
  keepChain,
  loadPreset,
  migrate,
  type PlaneDeps,
  verifyChain,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { type Backend, forEachBackend } from "../../core/test/db/backends.ts";
import { seededKeeper } from "../../core/test/helpers/chain.ts";
import { writtenBefore } from "../../core/test/helpers/older-log.ts";
import { item } from "../../core/test/unit/plane/helpers.ts";
import { createApp } from "../src/app.ts";
import { attestingDb } from "../src/attest.ts";
import { signatureCheck } from "../src/signature.ts";
import { workspaceOf } from "../src/workspace.ts";

const GHOST = "person:g\ud83d";
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const MAL = { id: "person:mal", level: "person", memberships: ["person:mal"], source: "user" };
const ghost = { id: GHOST, level: "person", memberships: [GHOST], source: "user" };

function served(backend: Backend, waiver: boolean) {
  const raw = backend.open();
  migrate(raw);
  const db = attestingDb(raw);
  keepChain(db, seededKeeper(7));
  let n = 0;
  const newId = () => id(700_000 + ++n);
  const adapter = createFakeAdapter();
  const deps: PlaneDeps = { db, adapter, policy: loadPreset("medium"), newId };
  const store = { name: "fake", root: "(memory)", adapter, owner: "mal", scope: "person:mal" };
  const app = createApp(workspaceOf(deps, { store }), {
    port: 7313,
    now: () => "2026-12-29T12:00:00.000Z",
    ...(waiver ? { auth: { mode: "insecure-loopback" as const } } : {}),
  });
  const post = async (path: string, body: unknown) => {
    const response = await app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, text: await response.text() };
  };
  return { db, newId, post };
}

forEachBackend((backend) => {
  describe(`a name written into content, on ${backend.name}`, () => {
    for (const waiver of [true, false])
      test(`${waiver ? "under the waiver" : "in process"}: it lets no one export or erase by it`, async () => {
        const { db, post } = served(backend, waiver);
        const mine = item(1, { scope: "person:mal", owner: "person:mal", content: { x: GHOST } });
        expect((await post("/items", { actor: MAL, item: mine })).status).toBe(200);
        const length = allEvents(db).length;
        const out = await post("/export", { actor: ghost });
        expect([out.status, out.text]).toEqual([400, expect.stringMatching(/half of a surrogate/)]);
        const never = { ...ghost, id: "person:z\ud83d", memberships: ["person:z\ud83d"] };
        const unknown = await post("/export", { actor: never });
        expect(unknown).toEqual(out);
        const erase = await post("/erase", { actor: ghost, person: GHOST });
        expect(erase.status).toBe(waiver ? 403 : 400);
        expect(allEvents(db)).toHaveLength(length);
        expect(verifyChain(db, { verify: signatureCheck }).first_break).toBeNull();
      });

    test("one an older log names takes their memory, and the log verifies after it", async () => {
      const { db, newId, post } = served(backend, true);
      writtenBefore(db, newId, item(2, { scope: "team:x", owner: GHOST } as never), "person:mal");
      const asked = { ...ghost, memberships: [GHOST, "team:x"] };
      const out = await post("/export", { actor: asked });
      expect(out.status, out.text).toBe(200);
      expect(JSON.parse(out.text).rows).toHaveLength(1);
      expect(allEvents(db).at(-1)?.actor).toBe(GHOST);
      expect(verifyChain(db, { verify: signatureCheck }).first_break).toBeNull();
    });
  });
});
