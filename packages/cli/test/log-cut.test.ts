// `engram log rollup`, `engram log seal` and `engram log verify --segment`
// (card GV18), as the card shows them offline: on a scratch log under
// redaction, read events rolled up, the log and the rollup file verified,
// a byte of the file tampered and verify FAILED naming the file; on a
// scratch log under shred with a test operator key, the same for a content
// seal; a seal under redaction refused with its rule. No model, no network.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { readdirSync, readFileSync, renameSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cutWriter, leftoverCuts } from "../src/log.ts";
import { cli, fixtureCopy, readArgs, tempDir } from "./helpers.ts";

/** An Ed25519 key pair in PEM files, from a fixed seed. */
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

const flipped = (path: string) => {
  const b = readFileSync(path);
  const at = Math.floor(b.length / 2);
  b[at] = (b[at] as number) ^ 0x40;
  writeFileSync(path, b);
};

describe("engram log rollup (card GV18)", () => {
  it("rolls up read events under redaction; the log and the file verify; a tampered byte fails naming the file", async () => {
    const dir = await tempDir();
    const out = await tempDir();
    const db = join(dir, "engram.db");
    const root = await fixtureCopy();
    expect((await cli(readArgs(db, root))).code).toBe(0);
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const { priv, pub } = keys(dir, "operator");
    // A cut needs its key and folder.
    expect((await cli(["log", "rollup", "--db", db, "--out", out])).code).toBe(2);
    expect((await cli(["log", "rollup", "--db", db, "--key", priv])).code).toBe(2);
    const r = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out, "--json"]);
    expect(r.code, r.out + r.err).toBe(0);
    const result = JSON.parse(r.out);
    expect(result).toMatchObject({ kind: "rollup", n: 1, codec: "zstd" });
    expect(result.events).toBeGreaterThan(0);
    const files = readdirSync(out);
    expect(files).toEqual([result.file]);
    const file = join(out, result.file);

    const v = await cli(["log", "verify", "--db", db, "--key", pub, "--segment", file]);
    expect(v.code, v.out + v.err).toBe(3);
    expect(v.out).toMatch(/ok {4}segments/);
    expect(v.out).toMatch(/\ncuts: 1 rollups \(\d+ read events rolled up\), 0 segments sealed\n/);
    expect(v.out).toMatch(/segment file .*: ok \(rollup 1, \d+ read events/);
    // Alone, with no log: OK under the pinned key.
    const alone = await cli([
      "log",
      "verify",
      "--db",
      join(dir, "none.db"),
      "--key",
      pub,
      "--segment",
      file,
    ]);
    expect(alone.code, alone.out).toBe(0);

    // Nothing more to roll up: exit 0, nothing written.
    const again = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out]);
    expect(again.code, again.err).toBe(0);
    expect(again.out).toMatch(/nothing to roll up/);
    expect(readdirSync(out)).toHaveLength(1);

    // A seal is refused under redaction, with its rule.
    const sealed = await cli(["log", "seal", "--db", db, "--key", priv, "--out", out]);
    expect(sealed.code).toBe(1);
    expect(sealed.err).toContain("engram/log/seal/redaction");

    flipped(file);
    const bad = await cli(["log", "verify", "--db", db, "--key", pub, "--segment", file]);
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/^engram log verify: FAILED\n/);
    expect(bad.out).toContain(`fail  segments: ${file}:`);
  });

  it("a file already under the next cut's name is refused by name and the cut rolled back; the number is free for the next (GV18's review)", async () => {
    const dir = await tempDir();
    const root = await fixtureCopy();
    const db = join(dir, "engram.db");
    const { priv } = keys(dir, "operator");
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const out1 = await tempDir();
    const first = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out1, "--json"]);
    expect(first.code, first.err).toBe(0);
    const name1 = JSON.parse(first.out).file as string;
    expect((await cli(readArgs(db, root))).code).toBe(0);
    // A file under rollup 2's name in the next folder (a log restored from a backup, say).
    const out2 = await tempDir();
    const name2 = name1.replace("-rollup-000001.", "-rollup-000002.");
    writeFileSync(join(out2, name2), "not this cut's");
    const taken = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out2]);
    expect(taken.code).not.toBe(0);
    expect(taken.err).toContain(`${join(out2, name2)} exists already`);
    // Nothing else written there: no temporary file left behind.
    expect(readdirSync(out2)).toEqual([name2]);
    const out3 = await tempDir();
    const next = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out3, "--json"]);
    expect(next.code, next.err).toBe(0);
    expect(JSON.parse(next.out)).toMatchObject({ n: 2, file: name2 });
    expect(readdirSync(out3)).toEqual([name2]);
  });

  it("a file put under the cut's name after its write is never replaced at the commit (GV18's second review)", async () => {
    const folder = await tempDir();
    const writer = cutWriter(folder);
    writer.write("x-rollup-000001.json.zst", new Uint8Array([1, 2, 3]));
    const path = join(folder, "x-rollup-000001.json.zst");
    writeFileSync(path, "another process's file");
    expect(() => writer.commit()).toThrow(
      /\.x-rollup-000001\.json\.zst\.\d+\.partial holds it.*exists already/,
    );
    expect(readFileSync(path, "utf8")).toBe("another process's file");
    // The cut's bytes are kept under the temporary name the message gives.
    expect(readdirSync(folder).sort()).toEqual(
      [`.x-rollup-000001.json.zst.${process.pid}.partial`, "x-rollup-000001.json.zst"].sort(),
    );
  });

  it("a write that puts fewer bytes than given is finished, and one that lies about it is refused before the commit (card GV68's review)", async () => {
    const folder = await tempDir();
    const bytes = new Uint8Array(1000).map((_, i) => i % 251);
    const name = "x-rollup-000001.json.zst";
    // At most 300 bytes a call, as a full pipe or a network share may take.
    let calls = 0;
    const short = cutWriter(folder, undefined, (fd, b, at) => {
      calls++;
      return writeSync(fd, b, at, Math.min(300, b.length - at));
    });
    short.write(name, bytes);
    expect(calls).toBe(4);
    short.commit();
    expect([...readFileSync(join(folder, name))]).toEqual([...bytes]);
    // Says it took all of it, and did not.
    const lying = await tempDir();
    const lost = cutWriter(lying, undefined, (fd, b, at) => {
      writeSync(fd, b, at, 400);
      return b.length - at;
    });
    expect(() => lost.write(name, bytes)).toThrow(
      /does not read back as it was written \(400 of 1000/,
    );
    lost.abort();
    expect(readdirSync(lying)).toEqual([]);
    // Takes nothing more: refused, not tried for ever.
    const full = cutWriter(lying, undefined, () => 0);
    expect(() => full.write(name, bytes)).toThrow(/took 0 of 1000 bytes; nothing is cut/);
    full.abort();
    expect(readdirSync(lying)).toEqual([]);
  });

  it("a temporary name that cannot be removed after the link is a note, not a failure (GV18's third review)", async () => {
    const folder = await tempDir();
    const writer = cutWriter(folder, () => {
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    });
    writer.write("x-rollup-000001.json.zst", new Uint8Array([1, 2, 3]));
    const note = writer.commit();
    const path = join(folder, "x-rollup-000001.json.zst");
    const tmp = join(folder, `.x-rollup-000001.json.zst.${process.pid}.partial`);
    expect(note).toBe(
      `the cut's file is under ${path}, but its temporary name ${tmp} could not be removed (EBUSY: resource busy or locked): delete ${tmp}, the same bytes`,
    );
    expect([...readFileSync(path)]).toEqual([1, 2, 3]);
    // A commit that removes its temporary name says nothing.
    const clean = cutWriter(await tempDir());
    clean.write("y-rollup-000001.json.zst", new Uint8Array([4]));
    expect(clean.commit()).toBeUndefined();
  });

  it("a leftover whose final name holds a file too, and one of a running process, are worded so (GV18's third review)", async () => {
    const folder = await tempDir();
    // A crash between the link and the removal: both names hold the cut.
    writeFileSync(join(folder, "a-rollup-000001.json.zst"), "cut");
    writeFileSync(join(folder, ".a-rollup-000001.json.zst.999999999.partial"), "cut");
    // Another log's cut in progress: a temporary name of a process that runs (the test's parent).
    writeFileSync(join(folder, `.b-rollup-000001.json.zst.${process.ppid}.partial`), "cut");
    // A crash leftover alone.
    writeFileSync(join(folder, ".c-rollup-000001.json.zst.999999999.partial"), "cut");
    const lines = leftoverCuts(folder).sort();
    expect(lines).toHaveLength(3);
    const [a, b, c] = lines as [string, string, string];
    expect(a).toContain(`${join(folder, "a-rollup-000001.json.zst")} holds a file too`);
    expect(a).not.toContain("rename it to");
    expect(b).toContain(`may be a cut in progress by process ${process.ppid}`);
    expect(c).toContain(`rename it to ${join(folder, "c-rollup-000001.json.zst")}, else delete it`);
    // This process's own temporary names are never another's cut in progress.
    expect(leftoverCuts(folder, process.ppid).join("\n")).not.toContain("in progress");
  });

  it("a cut's file left under its temporary name by a crash is named by the next cut (GV18's second review)", async () => {
    const dir = await tempDir();
    const out = await tempDir();
    const root = await fixtureCopy();
    const db = join(dir, "engram.db");
    const { priv, pub } = keys(dir, "operator");
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const first = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out, "--json"]);
    expect(first.code, first.err).toBe(0);
    const name = JSON.parse(first.out).file as string;
    // A crash between the commit and the rename: only the temporary file is left.
    const partial = `.${name}.4242.partial`;
    renameSync(join(out, name), join(out, partial));
    expect((await cli(readArgs(db, root))).code).toBe(0);
    const next = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out]);
    expect(next.code, next.err).toBe(0);
    expect(next.err).toContain(join(out, partial));
    expect(next.err).toContain(`rename it to ${join(out, name)}`);
    expect(next.err).toContain("engram log verify --segment");
    // The command it names tells: the file is the cut's own.
    const told = await cli([
      "log",
      "verify",
      "--db",
      db,
      "--key",
      pub,
      "--segment",
      join(out, partial),
    ]);
    expect(told.out).toMatch(/segment file .*: ok \(rollup 1/);
    // The file is the cut's own: it verifies once renamed.
    renameSync(join(out, partial), join(out, name));
    const v = await cli(["log", "verify", "--db", db, "--key", pub, "--segment", join(out, name)]);
    expect(v.out).toMatch(/segment file .*: ok \(rollup 1/);
  });

  it("engram explain of a rolled-up read names the rollup, its file and sha256, in text and --json (GV18's second review)", async () => {
    const dir = await tempDir();
    const out = await tempDir();
    const root = await fixtureCopy();
    const db = join(dir, "engram.db");
    const { priv } = keys(dir, "operator");
    const read = JSON.parse((await cli(readArgs(db, root, "--json"))).out);
    const before = await cli(["explain", read.read_id, "--db", db, "--owner", "dana", "--json"]);
    expect(before.code, before.err).toBe(0);
    const live = JSON.parse(before.out);
    expect(Array.isArray(live)).toBe(true);
    const r = await cli(["log", "rollup", "--db", db, "--key", priv, "--out", out, "--json"]);
    expect(r.code, r.err).toBe(0);
    const cut = JSON.parse(r.out);
    const shown = await cli(["explain", read.read_id, "--db", db, "--owner", "dana"]);
    expect(shown.code, shown.err).toBe(0);
    expect(shown.out).toContain(`read ${read.read_id}: 0 explanations`);
    expect(shown.out).toContain(`rolled up into rollup 1 (file ${cut.file}, sha256 ${cut.sha256})`);
    expect(shown.out).toContain("engram log verify --segment");
    const asJson = await cli(["explain", read.read_id, "--db", db, "--owner", "dana", "--json"]);
    expect(asJson.code, asJson.err).toBe(0);
    expect(JSON.parse(asJson.out)).toEqual({
      read_id: read.read_id,
      explanations: [],
      rolled_up: { rollup: 1, file: cut.file, sha256: cut.sha256 },
    });
  });
});

describe("a range longer than one file (card GV68)", () => {
  /** A log of six reads or more over the fixture folder, and the operator's keys. */
  async function readLog() {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const root = await fixtureCopy();
    const read = async (times: number) => {
      for (let i = 0; i < times; i++) expect((await cli(readArgs(db, root))).code).toBe(0);
    };
    await read(6);
    return { dir, db, read, ...keys(dir, "operator") };
  }
  const segments = (folder: string, files: readonly string[]) =>
    files.flatMap((f) => ["--segment", join(folder, f)]);

  it("rolls up into several files, lists each in text and in --json, and they verify together", async () => {
    const { db, read, priv, pub } = await readLog();
    const out = await tempDir();
    const cut = ["log", "rollup", "--db", db, "--key", priv, "--out", out, "--entries", "2"];
    const text = await cli(cut);
    expect(text.code, text.err).toBe(0);
    const files = readdirSync(out).sort();
    expect(files.length).toBe(3);
    expect(text.out).toMatch(
      /^engram log rollup: 6 read events and \d+ explanation rows of seqs 0 to \d+ of .* moved into 3 files/,
    );
    files.forEach((f, i) => {
      expect(text.out).toMatch(
        new RegExp(`\\n  rollup ${i + 1}: 2 read events .*file ${f.replaceAll(".", "\\.")} `),
      );
    });
    // Each file is said on stderr as it commits, and none says that no snapshot was saved.
    expect(text.err.match(/^engram log rollup: rollup \d: 2 read events /gm)).toHaveLength(3);
    expect(text.out + text.err).not.toContain("no projection snapshot saved");
    // The snapshot is the last file's, and the note is the last checkpoint's.
    expect(text.out.match(/projection snapshot 1 saved/g)).toHaveLength(1);
    expect(text.out.match(/^engram\.log\//gm)).toHaveLength(1);

    await read(5);
    const r = await cli([...cut, "--json"]);
    expect(r.code, r.err).toBe(0);
    const run = JSON.parse(r.out);
    expect(run.cuts.map((c: { n: number; events: number }) => [c.n, c.events])).toEqual([
      [4, 2],
      [5, 2],
      [6, 1],
    ]);
    expect(run).toMatchObject({ kind: "rollup", n: 6, events: 5, file: run.cuts[2].file });
    const all = readdirSync(out).sort();
    expect(all).toHaveLength(6);
    const v = await cli(["log", "verify", "--db", db, "--key", pub, ...segments(out, all)]);
    expect(v.code, v.out + v.err).toBe(3);
    expect(v.out).toMatch(/ok {4}segments/);
    expect(v.out.match(/^segment file .*: ok \(rollup \d/gm)).toHaveLength(6);
  });

  it("a run stopped by its second file leaves the first standing and named, and the next run goes on", async () => {
    const { db, priv, pub } = await readLog();
    const probe = await tempDir();
    const cut = (out: string, ...rest: string[]) =>
      cli(["log", "rollup", "--db", db, "--key", priv, "--out", out, "--entries", "2", ...rest]);
    // The second file's name is taken in the folder: its part is refused and rolled back.
    const first = await cli(["log", "verify", "--db", db, "--json"]);
    const name = (n: number) =>
      `${(JSON.parse(first.out).log as string).slice(0, 16)}-rollup-00000${n}.json.zst`;
    writeFileSync(join(probe, name(2)), "not this cut's");
    const stopped = await cut(probe, "--json");
    expect(stopped.code).toBe(1);
    expect(stopped.err.match(/\bstands?\b/g), "said once").toHaveLength(1);
    expect(stopped.err).toContain(
      `stopped after 1 file, each its own cut of the log, which stand: ${name(1)};`,
    );
    expect(stopped.err).toContain(`${join(probe, name(2))} exists already`);
    expect(JSON.parse(stopped.out).cuts).toMatchObject([{ n: 1, file: name(1) }]);
    expect(readdirSync(probe).sort()).toEqual([name(1), name(2)]);
    const v = await cli(["log", "verify", "--db", db, "--key", pub, ...segments(probe, [name(1)])]);
    expect(v.out).toMatch(/ok {4}segments/);
    const next = await tempDir();
    const rest = await cut(next);
    expect(rest.code, rest.err).toBe(0);
    expect(readdirSync(next).sort()).toEqual([name(2), name(3)]);
    const all = [...segments(probe, [name(1)]), ...segments(next, [name(2), name(3)])];
    const done = await cli(["log", "verify", "--db", db, "--key", pub, ...all]);
    expect(done.out).toMatch(/ok {4}segments/);
  });

  it("--entries takes a whole number a file can hold", async () => {
    const { db, priv } = await readLog();
    for (const n of ["1", "50001", "2.5", "many"]) {
      const r = await cli([
        "log",
        "rollup",
        "--db",
        db,
        "--key",
        priv,
        "--out",
        await tempDir(),
        "--entries",
        n,
      ]);
      expect(r.code, n).toBe(2);
      expect(r.err).toContain("from 2 to 50000");
    }
  });
});

describe("engram log seal (card GV18)", () => {
  it("seals a content segment under shred with a test operator key; the file verifies; a tampered byte fails naming it", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const keyDir = await tempDir();
    const out = await tempDir();
    const db = join(dir, "engram.db");
    const policy = join(dir, "shred.yaml");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const opKey = join(keyDir, "operator.key");
    expect((await cli(["operator-key", "create", "--out", opKey])).code).toBe(0);
    const env = { ENGRAM_OPERATOR_KEY: opKey };
    const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
    const w = await cli(["write", ...store, "--content", "a note of dana's"], { env });
    expect(w.code, w.err).toBe(0);
    const { priv, pub } = keys(dir, "operator");
    const s = await cli(
      ["log", "seal", "--db", db, "--policy", policy, "--key", priv, "--out", out, "--json"],
      { env },
    );
    expect(s.code, s.out + s.err).toBe(0);
    const result = JSON.parse(s.out);
    expect(result).toMatchObject({ kind: "seal", n: 1 });
    const file = join(out, result.file);
    const v = await cli(["log", "verify", "--db", db, "--key", pub, "--segment", file], { env });
    expect(v.code, v.out + v.err).toBe(3);
    expect(v.out).toMatch(/ok {4}segments/);
    expect(v.out).toMatch(/segment file .*: ok \(seal 1/);
    flipped(file);
    const bad = await cli(["log", "verify", "--db", db, "--key", pub, "--segment", file], { env });
    expect(bad.code).toBe(1);
    expect(bad.out).toContain(`fail  segments: ${file}:`);
  });

  it("seals a longer log in several segments, listed and verified in order (card GV68)", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const keyDir = await tempDir();
    const out = await tempDir();
    const db = join(dir, "engram.db");
    const policy = join(dir, "shred.yaml");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const opKey = join(keyDir, "operator.key");
    expect((await cli(["operator-key", "create", "--out", opKey])).code).toBe(0);
    const env = { ENGRAM_OPERATOR_KEY: opKey };
    const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
    for (const note of ["one", "two", "three", "four"])
      expect((await cli(["write", ...store, "--content", `note ${note}`], { env })).code).toBe(0);
    const { priv, pub } = keys(dir, "operator");
    const seal = ["log", "seal", "--db", db, "--policy", policy, "--key", priv, "--out", out];
    const s = await cli([...seal, "--entries", "3", "--json"], { env });
    expect(s.code, s.out + s.err).toBe(0);
    const files = JSON.parse(s.out).cuts.map((c: { file: string }) => c.file) as string[];
    expect(files.length).toBeGreaterThan(1);
    expect(readdirSync(out).sort()).toEqual(files);
    const verify = (names: readonly string[]) =>
      cli(
        [
          "log",
          "verify",
          "--db",
          db,
          "--key",
          pub,
          ...names.flatMap((f) => ["--segment", join(out, f)]),
        ],
        { env },
      );
    const v = await verify(files);
    expect(v.code, v.out + v.err).toBe(3);
    expect(v.out.match(/^segment file .*: ok \(seal \d/gm)).toHaveLength(files.length);
    const swapped = await verify([...files].reverse());
    expect(swapped.code).toBe(1);
    expect(swapped.out).toContain("sequence");
  });
});
