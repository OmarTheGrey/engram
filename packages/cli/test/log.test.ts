// `engram log verify` and `engram log checkpoint` (card E1.6) on a fixture
// log: the synthetic Claude Code memory folder read through the plane by its
// owner, so the CLI's handle keeps the chain from the first event. Unsigned,
// it verifies UNSIGNED (exit 3); with a checkpoint signed by an operator key,
// kept outside the log and given with --checkpoint, and the public key
// pinned, OK (exit 0); with that checkpoint stored in the log only, UNSIGNED,
// and a tail cut back to it is caught by the one kept outside (card E1.6c);
// an edited event body, FAILED
// (exit 1) with the first broken link named; a history rebuilt over an edited
// event fails against the checkpoint the operator kept. Since card E1.9 the
// report says what the chain covers, and an attestation row added after its
// event was chained fails at the attestations check.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, fixtureCopy, readArgs, tempDir } from "./helpers.ts";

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

async function fixtureLog() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, await fixtureCopy()));
  expect(r.code, r.err).toBe(0);
  return { dir, db };
}

describe("engram log verify --projection (card GV3's review, finding 5)", () => {
  it("rebuilds the projection from the events: OK on the fixture log, DIFFERS naming a tampered withhold flag, exit 1", async () => {
    const { db } = await fixtureLog();
    const ok = await cli(["log", "verify", "--projection", "--db", db]);
    expect(ok.code, ok.out + ok.err).toBe(0);
    expect(ok.out).toMatch(/^engram log verify --projection: OK\n/);
    expect(ok.out).toMatch(/note: the projection is not covered by the hash chain/);
    const handle = openSqlite(db);
    try {
      handle.exec("UPDATE projection_head SET withheld = 1 - withheld WHERE k = 0");
    } finally {
      handle.close();
    }
    const bad = await cli(["log", "verify", "--projection", "--db", db, "--json"]);
    expect(bad.code).toBe(1);
    const json = JSON.parse(bad.out);
    expect(json.verdict).toBe("DIFFERS");
    expect(json.first).toMatchObject({ table: "projection_head", column: "withheld" });
    // A projection check is not a chain check: no key, no checkpoint.
    const mixed = await cli(["log", "verify", "--projection", "--db", db, "--checkpoint", db]);
    expect(mixed.code).toBe(2);
  });
});

describe("engram log verify", () => {
  it("verifies a fixture log UNSIGNED with no checkpoint, exit 3", async () => {
    const { db } = await fixtureLog();
    const r = await cli(["log", "verify", "--db", db]);
    expect(r.code, r.err).toBe(3);
    expect(r.out).toMatch(/^engram log verify: UNSIGNED\n/);
    expect(r.out).toMatch(/ok {4}links/);
    expect(r.out).toMatch(/0 unchained/);
    expect(r.out).toMatch(/note: no checkpoint/);
    const json = JSON.parse((await cli(["log", "verify", "--db", db, "--json"])).out);
    expect(json.verdict).toBe("UNSIGNED");
    expect(json.counts.events).toBeGreaterThan(4);
  });

  it("shows what the chain covers, and fails on an attestation added after its event (card E1.9)", async () => {
    const { db } = await fixtureLog();
    const r = await cli(["log", "verify", "--db", db]);
    expect(r.out).toMatch(/ok {4}attestations/);
    expect(r.out).toMatch(/\nchain version 2: 0 attestations chained, 0 not covered\n/);
    const handle = openSqlite(db);
    try {
      handle
        .prepare(
          "INSERT INTO event_attestations (seq, event_id, surface, method, actor, issuer, subject) SELECT seq, id, 'http', 'api_key', actor, NULL, 'forged' FROM events WHERE seq = 0",
        )
        .run();
    } finally {
      handle.close();
    }
    const forged = await cli(["log", "verify", "--db", db]);
    expect(forged.code).toBe(1);
    expect(forged.out).toMatch(
      /fail {2}attestations: event 0 has an attestation row, but was chained without one/,
    );
    expect(forged.out).toMatch(/first broken link: attestations, chain position 1, event seq 0/);
  });

  it("verifies OK against a signed checkpoint and the pinned key, exit 0", async () => {
    const { dir, db } = await fixtureLog();
    const { priv, pub } = keys(dir, "operator");
    const out = join(dir, "checkpoint.json");
    const c = await cli(["log", "checkpoint", "--db", db, "--key", priv, "--out", out]);
    expect(c.code, c.err).toBe(0);
    expect(c.out).toMatch(/checkpoint 0 of .* signed, kept in/);
    const r = await cli(["log", "verify", "--db", db, "--key", pub, "--checkpoint", out]);
    expect(r.code, r.out + r.err).toBe(0);
    expect(r.out).toMatch(/^engram log verify: OK\n/);
    // Another key pinned: refused.
    const other = keys(dir, "someone-else");
    const wrong = await cli(["log", "verify", "--db", db, "--key", other.pub]);
    expect(wrong.code).toBe(1);
    expect(wrong.out).toMatch(/other than the pinned one/);
    // No key pinned: UNSIGNED, exit 3, whatever is signed (review fix pass, E1.6-4).
    const unpinned = await cli(["log", "verify", "--db", db]);
    expect(unpinned.code).toBe(3);
    expect(unpinned.out).toMatch(/no public key is pinned/);
  });

  it("answers UNSIGNED, not OK, for a tail cut back to a signed checkpoint stored in the log; the one kept outside detects the cut (card E1.6c, finding RDV-2)", async () => {
    const { dir, db } = await fixtureLog();
    const { priv, pub } = keys(dir, "operator");
    expect((await cli(["log", "checkpoint", "--db", db, "--key", priv])).code).toBe(0);
    const first = openSqlite(db);
    const size = Number(
      first.prepare("SELECT size FROM chain_checkpoints WHERE n = 0").get()?.size,
    );
    first.close();
    // More events, and a second signed checkpoint, kept outside the log too.
    expect((await cli([...readArgs(db, await fixtureCopy()), "a later query"])).code).toBe(0);
    const out = join(dir, "outside.json");
    expect((await cli(["log", "checkpoint", "--db", db, "--key", priv, "--out", out])).code).toBe(
      0,
    );
    const whole = await cli(["log", "verify", "--db", db, "--key", pub, "--checkpoint", out]);
    expect(whole.code, whole.out).toBe(0);
    const stored = await cli(["log", "verify", "--db", db, "--key", pub]);
    expect(stored.code).toBe(3);
    expect(stored.out).toMatch(/note: a signed checkpoint stored in the log covers the head/);
    // Cut back to the first checkpoint with database access only: the later
    // events, entries, salts and checkpoint deleted, the head row reset.
    const h = openSqlite(db);
    try {
      const last = h.prepare("SELECT hash FROM chain WHERE pos = ?").get(size - 1);
      const seq = Number(
        h.prepare("SELECT max(seq) AS s FROM chain WHERE pos < ? AND kind = 'event'").get(size)?.s,
      );
      h.prepare("DELETE FROM chain WHERE pos >= ?").run(size);
      h.prepare("DELETE FROM chain_salts WHERE seq > ?").run(seq);
      h.prepare("DELETE FROM event_attestations WHERE seq > ?").run(seq);
      h.prepare("DELETE FROM events WHERE seq > ?").run(seq);
      h.prepare("DELETE FROM chain_checkpoints WHERE size > ?").run(size);
      h.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
        size,
        String(last?.hash),
        seq,
      );
    } finally {
      h.close();
    }
    const cut = await cli(["log", "verify", "--db", db, "--key", pub]);
    expect(cut.code, cut.out).toBe(3);
    expect(cut.out).toMatch(/^engram log verify: UNSIGNED\n/);
    expect(cut.out).toMatch(
      /a tail cut back to a checkpoint stored in the log cannot be detected without one kept outside it/,
    );
    // The note's next step (E1.6c-2): the checkpoint kept outside given to
    // log checkpoint, which refuses on the cut log and writes nothing.
    expect(cut.out).toMatch(/give that one to log checkpoint --checkpoint too/);
    const count = () => {
      const r = openSqlite(db);
      try {
        return Number(r.prepare("SELECT count(*) AS n FROM chain_checkpoints").get()?.n);
      } finally {
        r.close();
      }
    };
    const before = count();
    const refused = await cli([
      "log",
      "checkpoint",
      "--db",
      db,
      "--key",
      priv,
      "--checkpoint",
      out,
    ]);
    expect(refused.code).toBe(1);
    expect(refused.err).toMatch(/does not verify .*its tail was cut/);
    expect(count()).toBe(before);
    const against = await cli(["log", "verify", "--db", db, "--key", pub, "--checkpoint", out]);
    expect(against.code).toBe(1);
    expect(against.out).toMatch(
      /fail {2}held: the held checkpoint 1 covers \d+ entries, but the chain holds \d+: its tail was cut/,
    );
  });

  it("refuses to sign a checkpoint over a history the held checkpoint contradicts (E1.6-2)", async () => {
    const { dir, db } = await fixtureLog();
    const { priv } = keys(dir, "operator");
    const out = join(dir, "checkpoint.json");
    expect((await cli(["log", "checkpoint", "--db", db, "--key", priv, "--out", out])).code).toBe(
      0,
    );
    // Another log in its place, its checkpoints gone: only the held one knows.
    const other = join(dir, "other.db");
    expect((await cli([...readArgs(other, await fixtureCopy()), "query that differs"])).code).toBe(
      0,
    );
    copyFileSync(other, db);
    const r = await cli(["log", "checkpoint", "--db", db, "--key", priv, "--checkpoint", out]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/does not verify .*held/);
  });

  it("names the first broken link of an edited event, exit 1", async () => {
    const { db } = await fixtureLog();
    const log = openSqlite(db);
    log
      .prepare(
        'UPDATE events SET body = replace(body, \'"decision":"allow"\', \'"decision":"deny"\') WHERE seq = 1',
      )
      .run();
    log.close();
    const r = await cli(["log", "verify", "--db", db]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^engram log verify: FAILED\n/);
    expect(r.out).toMatch(/first broken link: links, chain position 2, event seq 1/);
  });

  it("detects a rebuilt history against the checkpoint the operator kept", async () => {
    const { dir, db } = await fixtureLog();
    const out = join(dir, "checkpoint.json");
    expect((await cli(["log", "checkpoint", "--db", db, "--out", out])).code).toBe(0);
    // Another log in its place: the same commands, the chain rebuilt from nothing.
    const other = join(dir, "other.db");
    expect((await cli([...readArgs(other, await fixtureCopy()), "query that differs"])).code).toBe(
      0,
    );
    copyFileSync(other, db);
    const r = await cli(["log", "verify", "--db", db, "--checkpoint", out]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/fail {2}held: .* is of log [0-9a-f]+, not this log/);
  });

  it("refuses a missing log, bad flags and an unknown subcommand", async () => {
    const dir = await tempDir();
    expect((await cli(["log", "verify", "--db", join(dir, "none.db")])).err).toMatch(
      /no event log/,
    );
    expect((await cli(["log", "frobnicate"])).code).toBe(2);
    const { db } = await fixtureLog();
    const bad = join(dir, "not-a-key.pem");
    writeFileSync(bad, "not a key");
    expect((await cli(["log", "checkpoint", "--db", db, "--key", bad])).code).toBe(2);
    expect((await cli(["log", "verify", "--db", db, "--checkpoint", bad])).code).toBe(2);
  });
});
