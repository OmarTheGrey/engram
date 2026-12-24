// `engram log rebuild` and the snapshot at open (card GV19), as the card
// shows them offline: on a scratch log, reads rolled up (the cut saves the
// projection as a snapshot its boundary commits to), more reads, the
// projection's tables emptied by hand, then the log reopened by a read,
// which restores the projection from the snapshot and the events after it,
// and verified; the rebuild in place from the snapshot, from every event
// with --full, and from every event again when the snapshot is tampered,
// naming the check that refused it. No model, no network.
import { createHash, createPrivateKey } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { cli, fixtureCopy, readArgs, tempDir } from "./helpers.ts";

/** An Ed25519 private key in a PEM file, from a fixed seed. */
function privateKey(dir: string, seed: string) {
  const raw = createHash("sha256").update(seed).digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const key = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const path = join(dir, `${seed}.key.pem`);
  writeFileSync(path, key.export({ type: "pkcs8", format: "pem" }));
  return path;
}

/** Runs `sql` on the log's file, outside Engram. */
function onFile(db: string, sql: string) {
  const handle = new DatabaseSync(db);
  try {
    handle.exec(sql);
  } finally {
    handle.close();
  }
}

const count = (db: string, sql: string) => {
  const handle = new DatabaseSync(db);
  try {
    return Number((handle.prepare(sql).get() as { n: number }).n);
  } finally {
    handle.close();
  }
};

describe("engram log rebuild and the snapshot at open (card GV19)", () => {
  it("a rollup saves the projection; a lost projection comes back at open; the rebuild loads the snapshot, or every event", async () => {
    const dir = await tempDir();
    const out = await tempDir();
    const db = join(dir, "engram.db");
    const root = await fixtureCopy();
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const priv = privateKey(dir, "operator");
    const r = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(
      /; projection snapshot 1 saved \(\d+ items through seq \d+, \d+ bytes zstd\)/,
    );
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const items = count(db, "SELECT count(*) AS n FROM items");
    expect(items).toBeGreaterThan(0);

    // The projection's tables emptied by hand, as a log restored without them.
    onFile(
      db,
      "DELETE FROM items; DELETE FROM item_grants; DELETE FROM item_counts; DELETE FROM read_counts; DELETE FROM projection_head; DELETE FROM item_text_rows; INSERT INTO item_text (item_text) VALUES ('delete-all');",
    );
    // Reopened by a read: the projection comes back from the snapshot and its tail.
    expect((await cli(readArgs(db, root))).code).toBe(0);
    expect(count(db, "SELECT count(*) AS n FROM items")).toBe(items);
    const projection = await cli(["log", "verify", "--db", db, "--projection"]);
    expect(projection.code, projection.out).toBe(0);
    // The chain still verifies (no checkpoint kept outside, so UNSIGNED).
    const chain = await cli(["log", "verify", "--db", db]);
    expect(chain.code, chain.out).toBe(3);

    const fromSnapshot = await cli(["log", "rebuild", "--db", db]);
    expect(fromSnapshot.code, fromSnapshot.err).toBe(0);
    expect(fromSnapshot.out).toMatch(
      /rebuilt in place from snapshot 1 \(rollup 1, through seq \d+\) and the \d+ events after it; generation \d+/,
    );
    expect(fromSnapshot.out).toContain(
      "the chain was walked whole and the snapshot's root recomputed",
    );
    const fast = await cli(["log", "rebuild", "--db", db, "--fast", "--json"]);
    expect(fast.code, fast.err).toBe(0);
    expect(JSON.parse(fast.out)).toMatchObject({ from: "snapshot", walked: false, refused: [] });
    const full = await cli(["log", "rebuild", "--db", db, "--full", "--json"]);
    expect(full.code, full.err).toBe(0);
    expect(JSON.parse(full.out)).toMatchObject({ from: "events", snapshot: null });
    expect((await cli(["log", "rebuild", "--db", db, "--full", "--fast"])).code).toBe(2);

    // A tampered snapshot is refused, named, and the rebuild replays every event.
    onFile(db, `UPDATE projection_snapshots SET root = '${"0".repeat(64)}'`);
    const refused = await cli(["log", "rebuild", "--db", db]);
    expect(refused.code, refused.err).toBe(0);
    expect(refused.out).toMatch(/from every event \(\d+\)/);
    expect(refused.out).toMatch(/refused: snapshot 1 \(checkpoint\): /);
    expect((await cli(["log", "verify", "--db", db, "--projection"])).code).toBe(0);
  });

  it("the rebuild is the command's alone, its chain walk covering it; a cut over an edited projection saves none and says why", async () => {
    const dir = await tempDir();
    const out = await tempDir();
    const db = join(dir, "engram.db");
    const root = await fixtureCopy();
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const priv = privateKey(dir, "operator");
    expect((await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out])).code).toBe(0);
    expect((await cli(readArgs(db, root))).code).toBe(0);
    // The projection lost: the open no longer rebuilds it for this command.
    onFile(db, "DELETE FROM projection_head");
    const gen = count(db, "SELECT gen AS n FROM reach_epoch WHERE k = 0");
    const r = await cli(["log", "rebuild", "--db", db, "--json"]);
    expect(r.code, r.err).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({
      from: "snapshot",
      walked: true,
      generation: gen + 1,
    });

    // A status edited by hand, then a read and a cut: no snapshot of it.
    onFile(db, "UPDATE items SET status = 'retired' WHERE id = (SELECT min(id) FROM items)");
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const cut = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out]);
    expect(cut.code, cut.err).toBe(0);
    expect(cut.out).toMatch(
      /; no projection snapshot saved: the projection differs from the events \(items [^,]+, status\)/,
    );
    expect(count(db, "SELECT max(n) AS n FROM projection_snapshots")).toBe(1);
  });

  it("a log never cut keeps no snapshot and rebuilds from every event", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const root = await fixtureCopy();
    expect((await cli(readArgs(db, root))).code).toBe(0);
    expect(count(db, "SELECT count(*) AS n FROM projection_snapshots")).toBe(0);
    const r = await cli(["log", "rebuild", "--db", db, "--json"]);
    expect(r.code, r.err).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({
      from: "events",
      snapshot: null,
      refused: [],
      walked: false,
    });
  });
});
