// Card E2.16 review (finding E2.16-2): the shared opener keeps the log's
// digest key, so every surface over one log writes and matches the same
// adoption notes. Two workspaces over one SQLite file (as the CLI and the pi
// package open it) get the same key; an adoption by one of a record it denied
// is not gated again by the other; the key never reaches an event; and
// `workspaceOf`, which the bench seams use, keeps none, so research runs stay
// keyless. Postgres is covered by core's digest-key tests and by doctor's.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  adoptStoreItems,
  allEvents,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  readDigestKeyring,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { defaultDb, openWorkspace, workspaceOf } from "../src/workspace.ts";
import { id } from "./helpers.ts";

const AT = "2026-10-25T12:00:00.000Z";
const LATER = "2026-10-26T12:00:00.000Z";
const EVE: Actor = { id: "person:eve", level: "person", memberships: ["person:eve"] };

const record = (n: number): MemoryItem =>
  ({
    id: id(700 + n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: `pin ${4800 + n}`,
    provenance: {
      kind: "user",
      ref: "doc/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: AT,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

describe("the shared opener keeps the log's digest key (card E2.16)", () => {
  test("two workspaces over one log share one key, and the second adopts nothing the first denied", async () => {
    const home = mkdtempSync(join(tmpdir(), "engram-digest-home-"));
    let n = 0;
    const newId = () => id(++n);
    const open = () => openWorkspace({ db: defaultDb(home), cwd: home, home, env: {}, newId });
    const a = open();
    const b = open();
    try {
      const ka = a.deps.digest;
      const kb = b.deps.digest;
      expect(ka?.current.id).toMatch(/^[0-9a-f]{8}$/);
      expect(kb?.current.id).toBe(ka?.current.id);
      const store = createFakeAdapter();
      await store.write(record(1));
      await store.write(record(2));
      // Eve is no member of person:dana: every record is denied, with a note.
      const first = await adoptStoreItems({ ...a.deps, adapter: store }, EVE, "person:dana", AT);
      expect(first.denied).toBe(2);
      const events = allEvents(a.open().db);
      for (const e of events)
        expect(e.reason).toMatch(
          new RegExp(`; store item hmac-sha256:${ka?.current.id}:[0-9a-f]{64}$`),
        );
      const second = await adoptStoreItems(
        { ...b.deps, adapter: store },
        EVE,
        "person:dana",
        LATER,
      );
      expect(second).toMatchObject({ denied: 0, unchanged: 2 });
      expect(allEvents(b.open().db)).toHaveLength(events.length);
      const hex = Buffer.from(ka?.current.key ?? []).toString("hex");
      expect(JSON.stringify(allEvents(a.open().db))).not.toContain(hex);
    } finally {
      a.close();
      b.close();
    }
  });

  test("workspaceOf, over a log a research seam opened, makes no key", () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const ws = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => id(1),
    });
    expect(ws.deps.digest).toBeUndefined();
    expect(readDigestKeyring(db)).toBeUndefined();
  });
});
