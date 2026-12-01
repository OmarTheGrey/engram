// Card E2.16 review (finding E2.16-2): the pi extension follows the log's
// digest key when the log keeps one (openWorkspace makes it on every
// surface's log) and never makes one, so a research run's scratch log, which
// the runner hands the extension, stays keyless and its events unchanged.
import type { ToolCall } from "@earendil-works/pi-ai";
import { createFakeAdapter } from "@engram/adapters";
import {
  allEvents,
  keepDigestKey,
  loadPreset,
  migrate,
  openSqlite,
  readDigestKeyring,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { createEngramExtension } from "../src/index.ts";
import { AT, id, OMAR, startSession } from "./harness.ts";

const call = (callId: string, name: string, args: ToolCall["arguments"]) => ({
  toolCall: { id: callId, name, arguments: args },
});
const SCRIPT = [
  call("call-1", "memory_write", { scope: "person:omar", content: "omar ships on Tuesdays" }),
  call("call-2", "memory_read", { query: "ships" }),
  { text: "done" },
];

async function session(db: ReturnType<typeof openSqlite>) {
  let n = 0;
  const extension = createEngramExtension({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    actor: OMAR,
    newId: () => id(++n),
    now: () => AT,
    recall: false,
  });
  const run = await startSession(extension, SCRIPT, ["memory_write", "memory_read"]);
  try {
    await run.session.prompt("Remember how I ship.");
  } finally {
    run.session.dispose();
  }
}

describe("the pi extension and the log's digest key (card E2.16)", () => {
  test("a scratch log with no key stays without one", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    await session(db);
    expect(allEvents(db).length).toBeGreaterThan(0);
    expect(readDigestKeyring(db)).toBeUndefined();
  });

  test("a log that keeps a key keeps the same one, and nothing the session writes holds it", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    let k = 0;
    const ring = keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(++k) });
    await session(db);
    expect(readDigestKeyring(db)?.current.id).toBe(ring.current.id);
    expect(Number(db.prepare("SELECT count(*) AS n FROM digest_keys").get()?.n)).toBe(1);
    const hex = Buffer.from(ring.current.key).toString("hex");
    expect(JSON.stringify(allEvents(db))).not.toContain(hex);
  });
});
