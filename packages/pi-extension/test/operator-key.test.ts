// Card OKP, ADR 0051: the pi extension takes the operator key provider the
// pi package's opener loaded, so a shred policy runs in a pi session: the
// agent's writes into its person scope are sealed in the log and its reads
// open them; under redaction a log an earlier shred sealed opens with the
// provider and does not open without it. Without a provider a shred
// policy still fails closed with a reason. The provider here is a test's: AES-256-GCM under a seeded key with
// seeded nonces, never a real key file.
import { createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolCall } from "@earendil-works/pi-ai";
import { createFakeAdapter } from "@engram/adapters";
import {
  allEvents,
  type Db,
  dataKeyState,
  type KeyProvider,
  loadPreset,
  migrate,
  openSqlite,
  type Plane,
  type Policy,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { createEngramExtension } from "../src/index.ts";
import { AT, id, OMAR, startSession } from "./harness.ts";

const SECRET = "omar's badge pin is 5521";

/** A test's provider: every byte from a seeded SHA-256 counter, so runs repeat. */
function testProvider(seed: string): KeyProvider {
  let counter = 0;
  const draw = (n: number) =>
    new Uint8Array(createHash("sha256").update(`${seed}/${counter++}`).digest().subarray(0, n));
  const kek = draw(32);
  const name = `test-${seed}`;
  return {
    kek: name,
    alg: "aes-256-gcm",
    newDataKey: () => draw(32),
    wrap(dataKey, aad) {
      const nonce = draw(12);
      const cipher = createCipheriv("aes-256-gcm", kek, nonce);
      cipher.setAAD(aad);
      const body = Buffer.concat([cipher.update(dataKey), cipher.final()]);
      return new Uint8Array(Buffer.concat([nonce, body, cipher.getAuthTag()]));
    },
    unwrap(wrapped, aad, id) {
      if (id !== name) throw new Error(`no operator key ${id}`);
      const decipher = createDecipheriv("aes-256-gcm", kek, wrapped.subarray(0, 12));
      decipher.setAAD(aad);
      decipher.setAuthTag(wrapped.subarray(wrapped.length - 16));
      return new Uint8Array(
        Buffer.concat([
          decipher.update(wrapped.subarray(12, wrapped.length - 16)),
          decipher.final(),
        ]),
      );
    },
  };
}

const call = (callId: string, name: string, args: ToolCall["arguments"]) => ({
  toolCall: { id: callId, name, arguments: args },
});
const WRITE_AND_READ = [
  call("call-1", "memory_write", { scope: "person:omar", content: SECRET }),
  call("call-2", "memory_read", { query: "badge" }),
  { text: "done" },
];
const READ = [call("call-2", "memory_read", { query: "badge" }), { text: "done" }];

const shred = (): Policy => ({ ...loadPreset("medium"), erasure: { mode: "shred" } });

let sessions = 0;

/**
 * One session of `script` over `db`; returns the contents the extension's own
 * plane reads back for the agent afterwards (the memory tools keep item text
 * out of the session's transcript).
 */
async function session(
  db: Db,
  policy: Policy,
  script: typeof READ,
  keyProvider?: KeyProvider,
  adapter = createFakeAdapter(),
): Promise<unknown[]> {
  const base = 100 * ++sessions;
  let n = 0;
  let plane: Plane | undefined;
  const extension = createEngramExtension({
    db,
    adapter,
    policy,
    actor: OMAR,
    newId: () => id(base + ++n),
    now: () => AT,
    recall: false,
    wrapPlane: (p) => {
      plane = p;
      return p;
    },
    ...(keyProvider ? { keyProvider } : {}),
  });
  const run = await startSession(extension, script, ["memory_write", "memory_read"]);
  try {
    await run.session.prompt("Remember my badge pin.");
  } finally {
    run.session.dispose();
  }
  const read = await (plane as Plane).read({ ...OMAR, source: "user" }, { text: "badge", at: AT });
  return read.items.map((i) => i.content);
}

describe("the pi extension and the operator key (card OKP)", () => {
  test("under shred with the provider, the agent's write is sealed in the log and its read opens it", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const provider = testProvider("pi");
    await session(db, shred(), WRITE_AND_READ, provider);
    const bodies = db
      .prepare("SELECT body FROM events")
      .all()
      .map((r) => String(r.body));
    expect(bodies.some((b) => b.includes("engram:sealed:v1:"))).toBe(true);
    expect(bodies.join("\n")).not.toContain(SECRET);
    expect(dataKeyState(db, "person:omar")).toMatchObject({ state: "live", kek: "test-pi" });
    const write = allEvents(db).find((e) => e.op === "write" && e.decision === "allow");
    expect(write?.item?.content).toBe(SECRET);
    const read = allEvents(db).find((e) => e.op === "read");
    expect(read?.item_ids).toContain(write?.item_id);
  });

  test("under shred without a provider, the extension refuses with the reason", () => {
    const db = openSqlite(":memory:");
    migrate(db);
    expect(() =>
      createEngramExtension({
        db,
        adapter: createFakeAdapter(),
        policy: shred(),
        actor: OMAR,
        newId: () => id(1),
        now: () => AT,
      }),
    ).toThrow(/erasure.mode shred needs a key provider/);
  });

  test("under redaction, a log sealed by an earlier shred session opens only with the provider", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "engram-okp-pi-")), "engram.db");
    const provider = testProvider("redact");
    const store = createFakeAdapter();
    const first = openSqlite(file);
    migrate(first);
    expect(await session(first, shred(), WRITE_AND_READ, provider, store)).toContain(SECRET);
    first.close();
    // A new handle under the default erasure mode, given the provider: what was sealed opens.
    const second = openSqlite(file);
    expect(await session(second, loadPreset("medium"), READ, provider, store)).toContain(SECRET);
    second.close();
    // Given none, what was sealed does not open, and nothing reads as plaintext.
    const third = openSqlite(file);
    const answer = await session(third, loadPreset("medium"), READ, undefined, store);
    expect(answer).not.toContain(SECRET);
    // Its text does not open, so the search for it matches nothing.
    expect(answer).toEqual([]);
    third.close();
  });
});
