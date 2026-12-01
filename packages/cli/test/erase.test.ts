// `engram erase` and `engram verify-receipt` (card E9.14) on a files store:
// dana's memories written through the plane, her person scope erased with a
// signed receipt, and the receipt checked against the log and the store. The
// receipt verifies valid under the pinned key with the store reread (exit 0);
// without a key or without the store it is unchecked (exit 3); an edited
// receipt is invalid (exit 1); a deny erases nothing and writes no receipt;
// memories Engram did not write stay in the folder and are named; the
// receipt holds no content or name (rule 12).
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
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

/** A log and a files store with two of dana's memories written through the plane. */
async function workspace() {
  const dir = await tempDir();
  const root = await tempDir();
  const db = join(dir, "engram.db");
  const store = ["--root", root, "--owner", "dana", "--db", db];
  for (const content of [SECRET, "Dana prefers the blue runbook."]) {
    const w = await cli(["write", ...store, "--content", content]);
    expect(w.code, w.err).toBe(0);
  }
  return { dir, root, db, store, ...keys(dir, "operator") };
}

async function erased() {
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
  ]);
  expect(e.code, e.out + e.err).toBe(0);
  return { ...w, receipt, eraseOut: e.out };
}

describe("engram erase --receipt and engram verify-receipt", () => {
  it("erases, writes a signed receipt, and the receipt verifies valid with the store reread", async () => {
    const { root, db, pub, receipt, eraseOut } = await erased();
    expect(eraseOut).toMatch(/^engram erase: offboarded person:dana: 2 items erased/);
    expect(eraseOut).toContain("receipt: written to");
    expect(readdirSync(root).filter((f) => f.endsWith(".md"))).toEqual([]);
    const envelope = JSON.parse(readFileSync(receipt, "utf8"));
    expect(envelope.payloadType).toBe("application/vnd.in-toto+json");
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    expect(statement.predicateType).toBe("urn:engram:erasure-receipt:v1");
    expect(statement.predicate.issued_at).toBe(NOW);
    expect(statement.predicate.results.items_erased).toBe(2);
    expect(statement.predicate.results.store.deleted).toBe(2);
    const v = await cli([
      "verify-receipt",
      "--receipt",
      receipt,
      "--key",
      pub,
      "--db",
      db,
      "--store",
      "files",
      "--root",
      root,
      "--owner",
      "dana",
    ]);
    expect(v.code, v.out + v.err).toBe(0);
    expect(v.out).toMatch(/^engram verify-receipt: valid\n/);
    for (const check of ["envelope", "signature", "record", "targets", "log", "store:files"])
      expect(v.out).toMatch(new RegExp(`ok {9}${check}`));
    expect(v.out).toContain("cannot prove:");
    const json = JSON.parse(
      (
        await cli([
          "verify-receipt",
          "--receipt",
          receipt,
          "--key",
          pub,
          "--db",
          db,
          "--root",
          root,
          "--owner",
          "dana",
          "--json",
        ])
      ).out,
    );
    expect(json.verdict).toBe("valid");
  });

  it("answers unchecked, exit 3, without a trusted key or without the store", async () => {
    const { root, db, pub, receipt } = await erased();
    const nokey = await cli([
      "verify-receipt",
      "--receipt",
      receipt,
      "--db",
      db,
      "--root",
      root,
      "--owner",
      "dana",
    ]);
    expect(nokey.code, nokey.out + nokey.err).toBe(3);
    expect(nokey.out).toMatch(/^engram verify-receipt: unchecked\n/);
    expect(nokey.out).toMatch(/unchecked {2}signature: no trusted key/);
    const nostore = await cli(["verify-receipt", "--receipt", receipt, "--key", pub, "--db", db]);
    expect(nostore.code).toBe(3);
    expect(nostore.out).toMatch(/unchecked {2}store:files: the store files was not given/);
  });

  it("answers invalid, exit 1, for an edited receipt or another operator's key", async () => {
    const { dir, root, db, pub, receipt } = await erased();
    const envelope = JSON.parse(readFileSync(receipt, "utf8"));
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    statement.predicate.results.items_erased = 1;
    envelope.payload = Buffer.from(JSON.stringify(statement)).toString("base64");
    const edited = join(dir, "edited.json");
    writeFileSync(edited, JSON.stringify(envelope));
    const store = ["--db", db, "--root", root, "--owner", "dana"];
    const v = await cli(["verify-receipt", "--receipt", edited, "--key", pub, ...store]);
    expect(v.code).toBe(1);
    expect(v.out).toMatch(/^engram verify-receipt: invalid\n/);
    expect(v.out).toMatch(/fail {7}signature/);
    const theirs = keys(dir, "someone else");
    const w = await cli(["verify-receipt", "--receipt", receipt, "--key", theirs.pub, ...store]);
    expect(w.code).toBe(1);
    // Trusting both keys, the operator's signature counts.
    const both = await cli([
      "verify-receipt",
      "--receipt",
      receipt,
      "--key",
      theirs.pub,
      "--key",
      pub,
      ...store,
    ]);
    expect(both.code, both.out).toBe(0);
  });

  it("holds no content, path or name (rule 12)", async () => {
    const { receipt, root } = await erased();
    const text = readFileSync(receipt, "utf8");
    const payload = Buffer.from(JSON.parse(text).payload, "base64").toString("utf8");
    for (const t of [text, payload]) {
      expect(t).not.toContain("4417");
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
    expect(readdirSync(w.root).filter((f) => f.endsWith(".md"))).toHaveLength(2);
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
    ]);
    expect(e.code, e.out + e.err).toBe(0);
    expect(e.out).toMatch(/left in the store/);
    const v = await cli(["verify-receipt", "--receipt", receipt, "--key", pub, ...store]);
    expect(v.code, v.out).toBe(3);
    expect(v.out).toMatch(/unchecked {2}store:files: \d+ records? left in the store/);
  });

  it("refuses a receipt without a key, a key without a receipt, and a scope that is not a person's, exit 2", async () => {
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
    expect(e.out).not.toContain("4417");
  });
});
