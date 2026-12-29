// Card GV72's review: a served log records who made each event in a column of
// a side table, and chains a digest of that row. A column keeps half of a
// surrogate pair as U+FFFD and, on SQLite, gives a text back only to U+0000,
// so an older log's row reads back as other bytes than were digested, and the
// whole log failed verification for good.
//
// Held here, on each backend, for a row digested as it reads back (before card
// GV21, and now) and as it was given (served logs between the two): the log
// verifies, in place and as a sealed file; and every edit of the row or of the
// event, one to the look-alike included, is found as before.
import { describe, expect, test } from "vitest";
import { useSealing } from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import {
  ATTESTATION_KEY,
  type AttestationRecord,
  attestationDigest,
  attestationMatches,
  chainCanonical,
  keepChain,
  readAttestations,
} from "../../../src/log/chain.ts";
import { type CutFile, verifyCutFiles } from "../../../src/log/cut.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { namedInLog } from "../../../src/plane/named-in-log.ts";
import { keptAs, keptForms } from "../../../src/text.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import {
  attestingHandle,
  bodyAt,
  ed25519Check,
  fixedSigner,
  rehash,
  seededKeeper,
  setBodyAt,
} from "../../helpers/chain.ts";
import { writtenBefore } from "../../helpers/older-log.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const LONE = "person:a\ud83d";
const MARK = "person:a\ufffd";
const NUL = "person:a\u0000b";
const signer = fixedSigner();
const broken = (db: Db) => verifyChain(db, { verify: ed25519Check }).first_break?.check ?? null;

forEachBackend((backend) => {
  /** A served log of three reads, the middle one by `actor`, its row digested as given or as it reads back. */
  const served = (actor: string, as: "given" | "kept") => {
    const raw = backend.open();
    migrate(raw);
    const db = attestingHandle(raw);
    keepChain(db, seededKeeper(72));
    for (const [n, who] of ["person:dana", actor, "person:dana"].entries()) {
      db.next = {
        surface: "http",
        method: "insecure_loopback",
        actor: who,
        issuer: null,
        subject: null,
      };
      appendEvent(db, {
        id: id(900_000 + n),
        ts: AT,
        op: "read",
        item_id: null,
        actor: who,
        scope_from: null,
        scope_to: null,
        decision: "allow",
        reason: "returned 0 of 0",
        policy_id: "test/read/person",
        item_ids: [],
        schema_version: 1,
      });
    }
    db.next = undefined;
    if (as === "given") {
      // As a server chained it between cards GV21 and GV72: from what it inserted.
      const row = readAttestations(db).get(1) as AttestationRecord;
      const data = JSON.parse(
        String(db.prepare("SELECT data FROM chain WHERE seq = 1").get()?.data),
      );
      data[ATTESTATION_KEY] = attestationDigest({ ...row, actor });
      db.prepare("UPDATE chain SET data = ? WHERE seq = 1").run(chainCanonical(data));
      rehash(db, 1);
    }
    return db;
  };
  const names = [
    ["half of a surrogate pair", LONE],
    ["U+FFFD", MARK],
    // Postgres never held such an actor: its columns take no U+0000.
    ...(backend.name === "sqlite" ? [["U+0000", NUL]] : []),
  ] as [string, string][];

  describe(`an attested actor a column keeps otherwise, on ${backend.name}`, () => {
    for (const [name, actor] of names)
      for (const as of ["given", "kept"] as const)
        test(`${name}, digested as ${as}: the log verifies, and every edit is found`, () => {
          expect(broken(served(actor, as))).toBeNull();
          // Each column of the row, the actor to a look-alike of every kind among them.
          for (const [column, value] of [
            ["surface", "mcp"],
            ["method", "api_key"],
            ["issuer", "https://issuer.example"],
            ["subject", "k1"],
            ["event_id", id(5)],
            ["actor", "person:dana"],
            ["actor", `${actor.slice(0, 8)}x`],
            // What follows U+0000 no reader on SQLite is given, so an edit there is
            // not found: a limit older than the card, and the log's file is needed for it.
            ...(actor === NUL ? [] : [["actor", `${actor}\ufffd`]]),
            ...(actor === NUL ? [["actor", MARK]] : [["actor", "person:a"]]),
          ] as [string, string][]) {
            const db = served(actor, as);
            db.prepare(`UPDATE event_attestations SET ${column} = ? WHERE seq = 1`).run(value);
            expect([column, value, broken(db)]).toEqual([column, value, "attestations"]);
          }
          const gone = served(actor, as);
          gone.prepare("DELETE FROM event_attestations WHERE seq = 1").run();
          expect(broken(gone)).toBe("attestations");
          // The neighbour's sound row, edited to the name a column keeps of this one.
          const other = served(actor, as);
          other.prepare("UPDATE event_attestations SET actor = ? WHERE seq = 0").run(actor);
          expect(broken(other)).toBe("attestations");
          // The event's own column, and its body, to the look-alike and to anyone.
          for (const to of ["person:dana", actor === LONE ? MARK : LONE]) {
            const body = served(actor, as);
            setBodyAt(body, 1, { ...bodyAt(body, 1), actor: to });
            expect([to, broken(body)]).toEqual([to, "links"]);
          }
          const column = served(actor, as);
          column.prepare("UPDATE events SET actor = ? WHERE seq = 1").run("person:dana");
          expect(broken(column)).toBe("links");
        });

    test("a sealed file of such a log verifies, and one with an edited row does not", () => {
      for (const as of ["given", "kept"] as const)
        for (const edit of [false, true]) {
          const db = served(LONE, as);
          const files: CutFile[] = [];
          useSealing(db, fakeKeyProvider({ seed: "attested names" }), true);
          sealSegment(db, {
            at: AT,
            signer,
            verify: ed25519Check,
            policy: testPolicy({ erasure: { mode: "shred" } }),
            write: (file, bytes) => files.push({ name: file, bytes }),
          });
          expect(files).toHaveLength(1);
          expect(() =>
            verifyCutFiles(files, { verify: ed25519Check, pin: signer.publicKey }),
          ).not.toThrow();
          if (!edit) continue;
          db.prepare("UPDATE event_attestations SET method = 'jwt' WHERE seq = 1").run();
          expect(broken(db)).toBe("attestations");
        }
    });

    test("a digest is matched in two forms alone", () => {
      const row = (actor: string): AttestationRecord => ({
        ...{ seq: 1, event_id: id(1), surface: "http", method: "jwt", issuer: null, subject: "s" },
        actor,
      });
      const given = attestationDigest(row(LONE));
      const own = (id: string) => [keptAs(id, backend.name)];
      expect(attestationMatches(row(MARK), given, LONE, own)).toBe(true);
      expect(attestationMatches(row(MARK), given, MARK, own)).toBe(false);
      expect(attestationMatches(row(MARK), given, "person:dana", own)).toBe(false);
      expect(attestationMatches(row("person:a"), given, LONE, own)).toBe(false);
      expect(attestationMatches(row("person:dana"), given, "person:dana", own)).toBe(false);
      expect(attestationMatches({ ...row(MARK), subject: "t" }, given, LONE, own)).toBe(false);
      // A database keeps one form of U+0000; a file does not say whose it holds.
      const cut = attestationDigest(row(NUL));
      const [here, there] = [row("person:a"), row("person:a\ufffdb")];
      const [mine, others] = backend.name === "sqlite" ? [here, there] : [there, here];
      expect(attestationMatches(mine, cut, NUL, own)).toBe(true);
      expect(attestationMatches(others, cut, NUL, own)).toBe(false);
      for (const r of [mine, others]) expect(attestationMatches(r, cut, NUL, keptForms)).toBe(true);
    });
  });

  test(`a name quoted in someone's words is no one's, on ${backend.name}`, () => {
    const db = backend.open();
    migrate(db);
    let n = 0;
    const newId = () => id(900_000 + ++n);
    const put = (k: number, over: Record<string, unknown>) =>
      writtenBefore(
        db,
        newId,
        item(k, { scope: "team:x", owner: "person:w", ...over } as never),
        "person:w",
      );
    const provenance = item(1).provenance;
    put(1, { content: { actor: LONE, owner: LONE, grants: [{ to: LONE }] } });
    put(2, { content: LONE, provenance: { ...provenance, ref: LONE, actor: "person:w" } });
    put(3, { content: "x", provenance: { ...provenance, session_entry_id: `"${LONE}"` } });
    expect(namedInLog(db, LONE)).toBeUndefined();
    // Far more quotations than are read at once hide no true one after them.
    for (let k = 10; k < 260; k++) put(k, { content: { x: LONE } });
    expect(namedInLog(db, LONE)).toBeUndefined();
    put(300, { content: "x", owner: LONE });
    expect(namedInLog(db, LONE)).toBe(LONE);
    expect(namedInLog(db, MARK)).toBeUndefined();
    const grant = { class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" };
    put(301, { content: "x", grants: [{ ...grant, to: MARK }] });
    expect(namedInLog(db, MARK)).toBe(MARK);
    expect(namedInLog(db, "person:w")).toBeUndefined();
  });
});
