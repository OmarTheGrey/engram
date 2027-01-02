// `engram erase` and `engram verify-receipt` (card E9.14) on a files store:
// dana's memories written through the plane beside a team note that stays,
// her person scope erased with a signed receipt and the log reclaimed, and
// the receipt checked against the log and the store. The receipt verifies
// valid under the pinned key with the store reread (exit 0); without a key, a
// store, an existing root, the log reclaimed, or with an empty folder it is
// unchecked (exit 3); an edited receipt, another key or another folder is
// invalid (exit 1); a deny erases nothing and writes no receipt; memories
// Engram did not write stay in the folder and are named; the receipt holds no
// content or name (rule 12). The review fix pass (review-e9-14): nothing is
// erased when the receipt's folder or the chain is wrong (E9.14-2, E9.14-4), a
// rotated key is trusted beside the new one (E9.14-6), and a verification
// changes no byte of the log (E9.14-7).
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  clearTimeline,
  envelopeText,
  fillTimeline,
  loadPreset,
  openSqlite,
  signErasureReceipt,
  timelineGap,
} from "@engram/core";
import { eraseWorkspace, openWorkspace, signatureCheck } from "@engram/server";
import { describe, expect, it } from "vitest";
import { afterErasure, placeReceipt } from "../src/erase.ts";
import { checkpointSigner } from "../src/signing.ts";
import { cli, fixtureCopy, NOW, readArgs, tempDir } from "./helpers.ts";

/** An Ed25519 key pair in PEM files, from a fixed seed (no randomness in the test). */
function keys(dir: string, seed: string) {
  const raw = createHash("sha256").update(seed).digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const priv = join(dir, `${seed}.key.pem`);
  const pub = join(dir, `${seed}.pub.pem`);
  writeFileSync(priv, privateKey.export({ type: "pkcs8", format: "pem" }));
  writeFileSync(pub, createPublicKey(privateKey).export({ type: "spki", format: "pem" }));
  return { priv, pub };
}

const SECRET = "Dana's locker code is 4417";
const mdFiles = (root: string) => readdirSync(root).filter((f) => f.endsWith(".md"));

/** A log and a files store with two of dana's memories and a team note, written through the plane. */
async function workspace() {
  const dir = await tempDir();
  const root = await tempDir();
  const db = join(dir, "engram.db");
  const store = ["--root", root, "--owner", "dana", "--db", db];
  for (const content of [SECRET, "Dana prefers the blue runbook."]) {
    const w = await cli(["write", ...store, "--content", content]);
    expect(w.code, w.err).toBe(0);
  }
  // A record the erasure leaves: the verifier's positive control (E9.14-1).
  const team = await cli([
    "write",
    ...store,
    "--scope",
    "team:core",
    "--member",
    "person:dana",
    "--member",
    "team:core",
    "--content",
    "The team deploys on Tuesdays.",
  ]);
  expect(team.code, team.err).toBe(0);
  return { dir, root, db, store, ...keys(dir, "operator") };
}

async function erased(extra: string[] = ["--reclaim"]) {
  const w = await workspace();
  const receipt = join(w.dir, "receipt.json");
  const e = await cli([
    "erase",
    "--person",
    "person:dana",
    ...w.store,
    "--receipt",
    receipt,
    "--key",
    w.priv,
    ...extra,
  ]);
  expect(e.code, e.out + e.err).toBe(0);
  return { ...w, receipt, eraseOut: e.out };
}

const verify = (receipt: string, db: string, ...more: string[]) =>
  cli(["verify-receipt", "--receipt", receipt, "--db", db, ...more]);

describe("engram erase --receipt and engram verify-receipt", () => {
  it("erases, writes a signed receipt, and the receipt verifies valid with the store reread", async () => {
    const { root, db, pub, receipt, eraseOut } = await erased();
    expect(eraseOut).toMatch(/^engram erase: offboarded person:dana: 2 items erased/);
    expect(eraseOut).toContain("receipt: written to");
    expect(eraseOut).toContain("log reclaimed: secure_delete, VACUUM and a truncating checkpoint");
    expect(mdFiles(root)).toHaveLength(1);
    expect(readdirSync(join(receipt, ".."))).not.toContainEqual(expect.stringMatching(/\.tmp$/));
    const envelope = JSON.parse(readFileSync(receipt, "utf8"));
    expect(envelope.payloadType).toBe("application/vnd.in-toto+json");
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    expect(statement.predicateType).toBe("urn:engram:erasure-receipt:v1");
    expect(statement.predicate.issued_at).toBe(NOW);
    expect(statement.predicate.results.items_erased).toBe(2);
    expect(statement.predicate.results.store.deleted).toBe(2);
    expect(statement.predicate.targets[1].identity).toMatch(/^hmac-sha256:/);
    const store = ["--store", "files", "--root", root, "--owner", "dana"];
    const v = await verify(receipt, db, "--key", pub, ...store);
    expect(v.code, v.out + v.err).toBe(0);
    expect(v.out).toMatch(/^engram verify-receipt: valid\n/);
    for (const check of [
      "envelope",
      "signature",
      "record",
      "targets",
      "log",
      "store:files",
      "bytes",
    ])
      expect(v.out).toMatch(new RegExp(`ok {9}${check}`));
    expect(v.out).toContain("cannot prove:");
    const json = JSON.parse((await verify(receipt, db, "--key", pub, ...store, "--json")).out);
    expect(json.verdict).toBe("valid");
  });

  // Card GV59d3: what a server does by itself after an erasure is no use of the log.
  it("still verifies valid beside an idle server, whatever its background passes do", async () => {
    const { dir, root, db, pub, receipt } = await erased();
    let minute = 0;
    const now = () => new Date(Date.parse(NOW) + minute * 60_000).toISOString();
    let ids = 0;
    const server = openWorkspace({
      store: "files",
      root,
      owner: "dana",
      db,
      cwd: dir,
      home: dir,
      env: {},
      newId: () => `01990000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      adoption: { now, clock: { now: () => minute * 60_000, every: () => () => undefined } },
    });
    const store = ["--store", "files", "--root", root, "--owner", "dana"];
    const answer = async () => {
      const v = await verify(receipt, db, "--key", pub, ...store);
      return `${v.code} ${/(\w+) +bytes/.exec(v.out)?.[1]}`;
    };
    try {
      server.open();
      // Its first pass, one of the usual, and those past which each file is read again.
      for (minute of [0, 1, 11, 25]) {
        await server.adoption?.tick();
        expect(await answer(), `after the pass at minute ${minute}`).toBe("0 ok");
      }
    } finally {
      server.close();
    }
    expect(await answer()).toBe("0 ok");
  });

  // As before card GV59d3: a read keeps marks of the store, and the reclaim made
  // them already, so a read after it leaves no byte the check cannot vouch for.
  it("still verifies valid after others have read and guarded over a store with memories of its own", async () => {
    const w = await workspace();
    for (let k = 0; k < 12; k++) writeFileSync(join(w.root, `note-${k}.md`), `Runbook ${k}.`);
    const dana = ["--as", "person:dana", "--member", "person:dana"];
    const bob = ["--as", "person:bob", "--member", "person:bob"];
    expect((await cli(["read", "runbook", ...w.store, ...dana])).code).toBe(0);
    const note = ["write", ...w.store, ...bob, "--scope", "person:bob", "--content", "Bob's."];
    expect((await cli(note)).code).toBe(0);
    const receipt = join(w.dir, "receipt.json");
    const leaving = ["erase", "--person", "person:bob", ...w.store, ...bob];
    const e = await cli([...leaving, "--receipt", receipt, "--key", w.priv, "--reclaim"]);
    expect(e.code, e.out + e.err).toBe(0);
    const store = ["--store", "files", "--root", w.root, "--owner", "dana"];
    for (const use of ["nothing", "read", "read", "guard", "read"]) {
      if (use !== "nothing") {
        const used = await cli([use, "runbook", ...w.store, ...dana]);
        expect(used.code, used.err).toBe(0);
      }
      const v = await verify(receipt, w.db, "--key", w.pub, ...store);
      expect(v.out, `after ${use}`).toMatch(/ok {9}bytes/);
      expect(v.code, v.out).toBe(0);
    }
  });

  // Card GV59d4: a log written before the timeline's tables, whose erasure found them
  // empty: what is filled behind a server's answers afterwards is no use of the log either.
  it("still verifies valid after the tables of an older log were filled by whoever opened it next", async () => {
    const w = await workspace();
    let ids = 0;
    const open = (timeline: "leave") =>
      openWorkspace({
        ...{ store: "files", root: w.root, owner: "dana", db: w.db },
        ...{ cwd: w.dir, home: w.dir, env: {}, timeline },
        newId: () => `01990000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      });
    const ws = open("leave");
    const receipt = join(w.dir, "receipt.json");
    try {
      const { db } = ws.open(true);
      const dana = {
        ...{ id: "person:dana", level: "person" as const, source: "user" as const },
        memberships: ["person:dana"],
      };
      // More than one of a kind, so its total outgrows its row, which leaves the old one's bytes.
      for (let k = 0; k < 3; k++) await ws.plane.read(dana, { at: NOW });
      clearTimeline(db);
      // A longer log is not filled by the erasing command's own open either.
      expect(timelineGap(db).ready).toBe(false);
      const done = await eraseWorkspace(ws, dana, {
        ...{ person: "person:dana", roles: [], receipt: true, reclaim: true, now: () => NOW },
        verify: signatureCheck,
        place: (s) =>
          writeFileSync(
            receipt,
            envelopeText(signErasureReceipt(s, checkpointSigner(readFileSync(w.priv, "utf8")))),
          ),
      });
      expect(done.report.decision, done.report.reason).toBe("allow");
      expect(done.reclaimed).toEqual({ truncated: true });
    } finally {
      ws.close();
    }
    const answer = async () => {
      const store = ["--store", "files", "--root", w.root, "--owner", "dana"];
      const v = await verify(receipt, w.db, "--key", w.pub, ...store);
      return `${v.code} ${/(\w+) +bytes/.exec(v.out)?.[1]}`;
    };
    expect(await answer()).toBe("0 ok");
    const db = openSqlite(w.db);
    try {
      // As a server does behind its answers, some events at a time.
      expect(fillTimeline(db, { batch: 1 })).toBe(true);
      // None of the person's words, and what the tables do hold names them as the events do.
      for (const table of ["lanes", "apart", "totals", "marks"])
        expect(JSON.stringify(db.prepare(`SELECT * FROM timeline_${table}`).all())).not.toContain(
          "locker",
        );
    } finally {
      db.close();
    }
    expect(await answer()).toBe("0 ok");
  });

  it("answers unchecked, exit 3, without a trusted key or without the store", async () => {
    const { root, db, pub, receipt } = await erased();
    const nokey = await verify(receipt, db, "--root", root, "--owner", "dana");
    expect(nokey.code, nokey.out + nokey.err).toBe(3);
    expect(nokey.out).toMatch(/^engram verify-receipt: unchecked\n/);
    expect(nokey.out).toMatch(/unchecked {2}signature: no trusted key/);
    const nostore = await verify(receipt, db, "--key", pub);
    expect(nostore.code).toBe(3);
    expect(nostore.out).toMatch(/unchecked {2}store:files: the store files was not given/);
  });

  it("E9.14-1, E914V-2: a root that does not exist, an empty folder or another folder is unchecked, naming both possibilities", async () => {
    const { dir, root, db, pub, receipt } = await erased();
    const missing = await verify(
      receipt,
      db,
      "--key",
      pub,
      "--root",
      join(dir, "nowhere"),
      "--owner",
      "dana",
    );
    expect(missing.code, missing.out + missing.err).toBe(3);
    expect(missing.out).toMatch(/unchecked {2}store:files: the store root given does not exist/);
    const empty = await verify(
      receipt,
      db,
      "--key",
      pub,
      "--root",
      await tempDir(),
      "--owner",
      "dana",
    );
    expect(empty.code, empty.out).toBe(3);
    expect(empty.out).toMatch(
      /unchecked {2}store:files: the store given has another identity .*another store, or this store moved or renamed; give the store's root as it was when erased from/,
    );
    // The same folder's contents copied elsewhere: another store.
    const copy = await tempDir();
    cpSync(root, copy, { recursive: true });
    const moved = await verify(receipt, db, "--key", pub, "--root", copy, "--owner", "dana");
    expect(moved.code).toBe(3);
    // The receipt's folder emptied in place: the same identity, none of the log's live records.
    for (const f of mdFiles(root)) rmSync(join(root, f));
    const emptied = await verify(receipt, db, "--key", pub, "--root", root, "--owner", "dana");
    expect(emptied.code, emptied.out).toBe(3);
    expect(emptied.out).toMatch(/unchecked {2}store:files: .*not in the store given/);
  });

  it("E9.14-5: under redaction, a log not reclaimed is unchecked, naming the residue row", async () => {
    const { root, db, pub, receipt } = await erased([]);
    const v = await verify(receipt, db, "--key", pub, "--root", root, "--owner", "dana");
    expect(v.code, v.out).toBe(3);
    expect(v.out).toMatch(/unchecked {2}bytes: .*research\/results\/h3-erasure-residue\.json/);
  });

  it("answers invalid, exit 1, for an edited receipt or another operator's key", async () => {
    const { dir, root, db, pub, receipt } = await erased();
    const envelope = JSON.parse(readFileSync(receipt, "utf8"));
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    statement.predicate.results.items_erased = 1;
    envelope.payload = Buffer.from(JSON.stringify(statement)).toString("base64");
    const edited = join(dir, "edited.json");
    writeFileSync(edited, JSON.stringify(envelope));
    const store = ["--root", root, "--owner", "dana"];
    const v = await verify(edited, db, "--key", pub, ...store);
    expect(v.code).toBe(1);
    expect(v.out).toMatch(/^engram verify-receipt: invalid\n/);
    expect(v.out).toMatch(/fail {7}signature/);
    const theirs = keys(dir, "someone else");
    const w = await verify(receipt, db, "--key", theirs.pub, ...store);
    expect(w.code).toBe(1);
    // Trusting both keys, the operator's signature counts.
    const both = await verify(receipt, db, "--key", theirs.pub, "--key", pub, ...store);
    expect(both.code, both.out).toBe(0);
  });

  it("E9.14-6: a checkpoint under the old key does not refuse an erasure signed with the new one; both keys verify", async () => {
    const w = await workspace();
    const old = keys(w.dir, "old operator");
    expect((await cli(["log", "checkpoint", "--db", w.db, "--key", old.priv])).code).toBe(0);
    const receipt = join(w.dir, "receipt.json");
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...w.store,
      "--receipt",
      receipt,
      "--key",
      w.priv,
      "--reclaim",
    ]);
    expect(e.code, e.out + e.err).toBe(0);
    const store = ["--root", w.root, "--owner", "dana"];
    const both = await verify(receipt, w.db, "--key", old.pub, "--key", w.pub, ...store);
    expect(both.code, both.out).toBe(0);
    const onlyNew = await verify(receipt, w.db, "--key", w.pub, ...store);
    expect(onlyNew.code).toBe(1);
    expect(onlyNew.out).toMatch(/fail {7}chain/);
  });

  it("E9.14-7: a verification changes no byte of the log, a write-ahead log left behind included", async () => {
    const { root, db, pub, receipt } = await erased([]);
    // A write-ahead log as a process that stopped leaves it: a writer holds the log while it is copied.
    const writer = openSqlite(db);
    writer.exec("CREATE TABLE IF NOT EXISTS e914_probe (x)");
    writer.exec("INSERT INTO e914_probe VALUES (1)");
    const copy = join(await tempDir(), "engram.db");
    cpSync(db, copy);
    cpSync(`${db}-wal`, `${copy}-wal`);
    writer.close();
    const hash = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
    const before = [hash(copy), hash(`${copy}-wal`)];
    const outs: string[] = [];
    for (let run = 0; run < 2; run++) {
      const v = await verify(receipt, copy, "--key", pub, "--root", root, "--owner", "dana");
      outs.push(v.out);
      expect([hash(copy), hash(`${copy}-wal`)]).toEqual(before);
    }
    expect(outs[1]).toBe(outs[0]);
  });

  it("holds no content, path or name (rule 12)", async () => {
    const { receipt, root } = await erased();
    const text = readFileSync(receipt, "utf8");
    const payload = Buffer.from(JSON.parse(text).payload, "base64").toString("utf8");
    for (const t of [text, payload]) {
      expect(t).not.toContain("code is 4417");
      expect(t).not.toContain("locker");
      expect(t).not.toContain("dana");
      expect(t).not.toContain(root);
    }
  });

  it("a deny erases nothing and writes no receipt, exit 1", async () => {
    const w = await workspace();
    const receipt = join(w.dir, "receipt.json");
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...w.store,
      "--as",
      "person:omar",
      "--receipt",
      receipt,
      "--key",
      w.priv,
    ]);
    expect(e.code).toBe(1);
    expect(e.out).toMatch(/^engram erase: denied: person:omar is not a member of person:dana/);
    expect(existsSync(receipt)).toBe(false);
    expect(mdFiles(w.root)).toHaveLength(3);
  });

  it("E9.14-2: a receipt whose folder does not exist refuses before anything is erased, exit 2", async () => {
    const w = await workspace();
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...w.store,
      "--receipt",
      join(w.dir, "missing", "r.json"),
      "--key",
      w.priv,
    ]);
    expect(e.code, e.out + e.err).toBe(2);
    expect(e.err).toContain("does not exist; nothing was erased");
    expect(mdFiles(w.root)).toHaveLength(3);
  });

  it("E914V-1: a receipt naming a directory, a read-only file, the log, its WAL or the key refuses before anything is erased, exit 2", async () => {
    const w = await workspace();
    const readOnly = join(w.dir, "readonly.json");
    writeFileSync(readOnly, "{}");
    chmodSync(readOnly, 0o444);
    mkdirSync(join(w.dir, "a-folder"));
    // The case and the separators of a path do not matter where the file system ignores them.
    const caseOf = (p: string) =>
      process.platform === "win32" || process.platform === "darwin" ? p.toUpperCase() : p;
    const cases: [string, string][] = [
      [join(w.dir, "a-folder"), "it is a directory"],
      [readOnly, "it exists and cannot be written"],
      [w.db, "it is the event log, which a receipt must not replace"],
      [`${w.db}-wal`, "it is the event log's write-ahead log"],
      [caseOf(w.priv), "it is the operator's key"],
      // A file the log has not made yet (the log is closed): no real path to restore its case.
      [caseOf(`${w.db}-shm`), "it is the event log's shared memory"],
    ];
    for (const [receipt, why] of cases) {
      const e = await cli([
        "erase",
        "--person",
        "person:dana",
        ...w.store,
        "--receipt",
        receipt,
        "--key",
        w.priv,
      ]);
      expect(e.code, `${receipt}: ${e.out}${e.err}`).toBe(2);
      expect(e.err).toContain(why);
      expect(e.err).toContain("nothing was erased");
    }
    expect(mdFiles(w.root)).toHaveLength(3);
    expect(readFileSync(w.priv, "utf8")).toContain("PRIVATE KEY");
    chmodSync(readOnly, 0o644);
  });

  it("E914V-1: a folder that does not take the receipt's temporary file refuses before anything is erased, exit 2", async () => {
    const w = await workspace();
    // The temporary file's name taken by a folder: the probe write fails, as in a folder that takes no file.
    mkdirSync(join(w.dir, `.r.json.${process.pid}.tmp`));
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...w.store,
      "--receipt",
      join(w.dir, "r.json"),
      "--key",
      w.priv,
    ]);
    expect(e.code, e.out + e.err).toBe(2);
    expect(e.err).toContain("does not take a new file; nothing was erased");
    expect(mdFiles(w.root)).toHaveLength(3);
  });

  it("E914V-1: a rename that fails names the temporary file holding the signed receipt", async () => {
    const dir = await tempDir();
    const file = join(dir, "taken");
    mkdirSync(file);
    writeFileSync(join(file, "inside"), "x");
    const target = { file, temp: join(dir, ".taken.tmp") };
    expect(() => placeReceipt(target, "the receipt")).toThrow(
      new RegExp(`the signed receipt is in ${target.temp.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}`),
    );
    expect(readFileSync(target.temp, "utf8")).toBe("the receipt");
    const ok = { file: join(dir, "r.json"), temp: join(dir, ".r.json.tmp") };
    placeReceipt(ok, "the receipt");
    expect([readFileSync(ok.file, "utf8"), existsSync(ok.temp)]).toEqual(["the receipt", false]);
  });

  it("E914V-1: the receipt is written before the reclaim, and a reclaim that fails leaves it standing", () => {
    const order: string[] = [];
    const failed = afterErasure({
      receipt: () => order.push("receipt"),
      reclaim: () => {
        order.push("reclaim");
        throw new Error("database is locked");
      },
    });
    expect(order).toEqual(["receipt", "reclaim"]);
    expect(failed).toEqual({ reclaimError: "database is locked" });
    expect(afterErasure({ receipt: () => {}, reclaim: () => ({ truncated: true }) })).toEqual({
      reclaimed: { truncated: true },
    });
    expect(afterErasure({})).toEqual({});
  });

  it("E9.14-4: a log whose chain does not verify refuses before anything is erased, exit 1", async () => {
    const w = await workspace();
    const log = openSqlite(w.db);
    log.prepare("UPDATE chain SET hash = ? WHERE pos = 1").run("0".repeat(64));
    log.close();
    const receipt = join(w.dir, "receipt.json");
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...w.store,
      "--receipt",
      receipt,
      "--key",
      w.priv,
    ]);
    expect(e.code, e.out + e.err).toBe(1);
    expect(e.err).toContain("the log does not verify");
    expect(e.err).toContain("nothing was erased and no receipt is written");
    expect(mdFiles(w.root)).toHaveLength(3);
    expect(existsSync(receipt)).toBe(false);
  });

  it("memories Engram did not write stay in the folder: the receipt names them, unchecked until deleted there", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const folder = await fixtureCopy();
    const r = await cli(readArgs(db, folder));
    expect(r.code, r.err).toBe(0);
    const { priv, pub } = keys(dir, "operator");
    const receipt = join(dir, "receipt.json");
    const store = ["--root", folder, "--owner", "dana", "--db", db];
    const e = await cli([
      "erase",
      "--person",
      "person:dana",
      ...store,
      "--receipt",
      receipt,
      "--key",
      priv,
      "--reclaim",
    ]);
    expect(e.code, e.out + e.err).toBe(0);
    expect(e.out).toMatch(/left in the store/);
    const v = await verify(receipt, db, "--key", pub, "--root", folder, "--owner", "dana");
    expect(v.code, v.out).toBe(3);
    expect(v.out).toMatch(/unchecked {2}store:files: .*\d+ records? left in the store/);
  });

  it("refuses a receipt without a key, a key without a receipt, a scope that is not a person's, and --reclaim off SQLite, exit 2", async () => {
    const w = await workspace();
    const person = ["--person", "person:dana", ...w.store];
    expect((await cli(["erase", ...person, "--receipt", join(w.dir, "r.json")])).code).toBe(2);
    expect((await cli(["erase", ...person, "--key", w.priv])).code).toBe(2);
    const team = await cli(["erase", "--person", "team:core", ...w.store]);
    expect(team.code).toBe(2);
    expect(team.err).toContain("is not a person scope");
    const bad = await cli(["erase", ...person, "--handover", "team:x=person:bo"]);
    expect(bad.code).toBe(2);
    expect((await cli(["verify-receipt", "--db", w.db])).code).toBe(2);
  });

  it("prints the report as JSON with the events by seq and rule only", async () => {
    const w = await workspace();
    const e = await cli(["erase", "--person", "person:dana", ...w.store, "--json"]);
    expect(e.code, e.err).toBe(0);
    const report = JSON.parse(e.out);
    expect(report.decision).toBe("allow");
    expect(report.erased.items).toHaveLength(2);
    expect(report.receipt).toBeNull();
    expect(Object.keys(report.events[0]).sort()).toEqual([
      "decision",
      "id",
      "op",
      "policy_id",
      "seq",
    ]);
    expect(e.out).not.toContain("code is 4417");
  });
});

// Card OKP (finding E9.14-10, its backlog row): erase opens its workspace
// through the shared opener and verify-receipt loads the same key file, both
// from ENGRAM_OPERATOR_KEY, so under shred the receipt is issued and its
// subject, keyed under a digest key held wrapped, checks with the key named.
describe("engram erase and verify-receipt under shred, with the operator key (card OKP)", () => {
  it("erases with a receipt under shred, and the subject checks only with ENGRAM_OPERATOR_KEY named", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const keyDir = await tempDir();
    const db = join(dir, "engram.db");
    const policy = join(dir, "shred.yaml");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const opKey = join(keyDir, "operator.key");
    expect((await cli(["operator-key", "create", "--out", opKey])).code).toBe(0);
    const env = { ENGRAM_OPERATOR_KEY: opKey };
    const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
    const w = await cli(["write", ...store, "--content", SECRET], { env });
    expect(w.code, w.err).toBe(0);
    const { priv, pub } = keys(dir, "operator");
    const receipt = join(dir, "receipt.json");
    const args = [
      "erase",
      "--person",
      "person:dana",
      ...store,
      "--receipt",
      receipt,
      "--key",
      priv,
    ];
    // Without the key the shred policy fails closed before anything is erased.
    const bare = await cli(args);
    expect(bare.code).toBe(2);
    expect(bare.err).toContain("ENGRAM_OPERATOR_KEY");
    expect(existsSync(receipt)).toBe(false);
    const e = await cli([...args, "--reclaim"], { env });
    expect(e.code, e.out + e.err).toBe(0);
    expect(e.out).toMatch(/data key versions shredded: 1/);
    const check = [
      "--key",
      pub,
      "--policy",
      policy,
      "--store",
      "files",
      "--root",
      root,
      "--owner",
      "dana",
    ];
    const noKey = await verify(receipt, db, ...check, "--json");
    const withKey = await cli(
      ["verify-receipt", "--receipt", receipt, "--db", db, ...check, "--json"],
      { env },
    );
    expect(withKey.code, withKey.out + withKey.err).not.toBe(1);
    const subject = (r: { out: string }) =>
      (JSON.parse(r.out) as { checks: { name: string; status: string }[] }).checks.find(
        (c) => c.name === "subject",
      );
    expect(subject(withKey)?.status).toBe("ok");
    expect(subject(noKey)?.status).not.toBe("ok");
    // The store is reread in its sealing wrapper, as the opener wrote it.
    const targets = (r: { out: string }) =>
      (JSON.parse(r.out) as { checks: { name: string; status: string }[] }).checks.find(
        (c) => c.name === "targets",
      );
    expect(targets(withKey)?.status).toBe("ok");
    expect(JSON.parse(withKey.out).verdict, withKey.out).not.toBe("invalid");
  });
});
