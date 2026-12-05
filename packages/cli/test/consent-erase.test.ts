// Card TW40's review, finding F4, on the CLI: a person who declared opt-outs
// is erased (`engram erase`, card E9.14) under redaction, the policy's
// default. Their declared topics and carve-outs, a withdrawn one included,
// are deleted with them; with --reclaim (secure_delete, VACUUM and a
// truncating checkpoint) no byte of the log or its write-ahead log holds the
// words. Without it the erasure names the residue it did not reach, and the
// receipt's "cannot prove" account says the declared words may stay in free
// pages until a reclaim.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const WORDS = ["zebracornword", "okapiword", "quaggaword"];

function operatorKey(dir: string) {
  const raw = createHash("sha256").update("operator").digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const key = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const priv = join(dir, "operator.key.pem");
  writeFileSync(priv, key.export({ type: "pkcs8", format: "pem" }));
  const pub = join(dir, "operator.pub.pem");
  writeFileSync(pub, createPublicKey(key).export({ type: "spki", format: "pem" }));
  return { priv, pub };
}

/** Every byte of the log and its write-ahead log, as text. */
const bytesOf = (db: string) =>
  [db, `${db}-wal`]
    .map((f) => {
      try {
        return readFileSync(f).toString("latin1");
      } catch {
        return "";
      }
    })
    .join("\n");

async function declared() {
  const dir = await tempDir();
  const root = await tempDir();
  const db = join(dir, "engram.db");
  const store = ["--root", root, "--owner", "dana", "--db", db];
  expect((await cli(["write", ...store, "--content", "Dana prefers mornings."])).code).toBe(0);
  const kept = await cli([
    ...["consent", "declare", ...store],
    ...["--topic", "zebracornword", "--except", "okapiword"],
  ]);
  expect(kept.code, kept.err).toBe(0);
  const gone = await cli(["consent", "declare", ...store, "--topic", "quaggaword", "--json"]);
  const id = (JSON.parse(gone.out) as { opt_out: { id: string } }).opt_out.id;
  expect((await cli(["consent", "withdraw", id, ...store])).code).toBe(0);
  return { dir, db, store, ...operatorKey(dir) };
}

describe("a declared opt-out's words under erasure by redaction (F4)", () => {
  it("with --reclaim, no byte of the log or its write-ahead log holds them", async () => {
    const w = await declared();
    const receipt = join(w.dir, "receipt.json");
    const e = await cli([
      ...["erase", "--person", "person:dana", ...w.store],
      ...["--receipt", receipt, "--key", w.priv, "--reclaim"],
    ]);
    expect(e.code, e.out + e.err).toBe(0);
    const all = bytesOf(w.db);
    for (const word of WORDS) expect(all, word).not.toContain(word);
  });

  it("without it, the erasure names the residue and the receipt cannot prove the words gone", async () => {
    const w = await declared();
    const receipt = join(w.dir, "receipt.json");
    const e = await cli([
      ...["erase", "--person", "person:dana", ...w.store],
      ...["--receipt", receipt, "--key", w.priv],
    ]);
    expect(e.code, e.out + e.err).toBe(0);
    expect(e.out).toContain("person-keyed side tables (consent_opt_outs) were deleted");
    const v = await cli(["verify-receipt", "--receipt", receipt, "--db", w.db, "--key", w.pub]);
    expect(v.out).toContain("cannot prove:");
    expect(v.out).toContain("the person declared consent opt-outs");
  });
});
