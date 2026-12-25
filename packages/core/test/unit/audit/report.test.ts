// The signed audit report (card E9.15): a content-free in-toto Statement of a
// window of the log in a DSSE envelope. The acceptance: verify passes on a
// fixture log; a tampered statement and an edited log both fail. Around it:
// DSSE's own test vector, deterministic bytes for a given log, clock and key,
// no content or name in the bytes (AGENTS.md rule 12), a viewer's report
// counting only what the viewer may see (RD1), and the refusals.
import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import {
  envelopeSignedBy,
  envelopeText,
  IN_TOTO_PAYLOAD_TYPE,
  pae,
  parseEnvelope,
  payloadBytes,
} from "../../../src/audit/dsse.ts";
import {
  AUDIT_COUNTING,
  AUDIT_PREDICATE_TYPE,
  type AuditStatement,
  auditPredicate,
  auditStatement,
  auditStatementOf,
  declaredSha256,
  STATEMENT_TYPE,
  signAuditStatement,
  statementBytes,
  verifyAuditReport,
} from "../../../src/audit/report.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import { parseEvent } from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { dogfoodReport, parseEventRows, printableRules } from "../../../src/dogfood.ts";
import { allEvents } from "../../../src/events.ts";
import { keepChain, readGenesis, readHead } from "../../../src/log/chain.ts";
import { readFacetCommitments } from "../../../src/log/facet-commit.ts";
import { writeCheckpoint } from "../../../src/log/verify.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { createPlane } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend, sqliteBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import {
  bodyAt,
  ed25519Check,
  fixedSigner,
  rehash,
  seededKeeper,
  setBodyAt,
} from "../../helpers/chain.ts";
import { id, item, testPolicy } from "../plane/helpers.ts";

const FROM = "2026-11-01T00:00:00Z";
const TO = "2026-11-02T00:00:00Z";
const ISSUED = "2026-11-03T08:00:00Z";
const CANARY = "CANARY-e915-7f3a";

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:platform"],
};
const omar: Actor = { id: "person:omar", level: "person", memberships: ["person:omar"] };
/** A viewer of the team only: none of dana's person scope. */
const teamViewer: Actor = { id: "team:platform", level: "team", memberships: ["team:platform"] };

const signer = fixedSigner();
const pinned = { verify: ed25519Check, pin: signer.key };

/** The fixture log: a chained log of writes, denials and a read, around and in the window, checkpointed and signed. */
async function fixtureLog(db: Db, policy: Policy = testPolicy()) {
  migrate(db);
  keepChain(db, seededKeeper(915));
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(915_000 + ++n),
  });
  const mine = (k: number, over = {}) =>
    item(k, { scope: "person:dana", owner: "person:dana", content: `${CANARY} ${k}`, ...over });
  await plane.write(dana, mine(1), "2026-10-31T23:00:00Z"); // before the window
  await plane.write(dana, mine(2), "2026-11-01T09:00:00Z");
  await plane.write(
    dana,
    item(3, { scope: "team:platform", owner: "person:dana", content: `${CANARY} team` }),
    "2026-11-01T10:00:00Z",
  );
  await plane.write(dana, mine(4, { confidence: 0.1 }), "2026-11-01T11:00:00Z"); // under the floor
  await plane.write(omar, mine(5), "2026-11-01T12:00:00Z"); // not a member
  await plane.read(dana, { at: "2026-11-01T13:00:00Z" });
  await plane.write(dana, mine(6), "2026-11-02T00:00:00Z"); // at `to`: outside
  writeCheckpoint(db, "2026-11-02T01:00:00Z", signer, pinned);
  return { plane, policy };
}

async function exported(db: Db, viewer?: Actor, declared?: Actor[]) {
  const { plane, policy } = await fixtureLog(db);
  const statement = auditStatement(db, {
    from: FROM,
    to: TO,
    at: ISSUED,
    policy,
    ...pinned,
    ...(viewer === undefined ? {} : { viewer }),
    ...(declared === undefined ? {} : { declared }),
  });
  const envelope = signAuditStatement(statement, signer);
  return { plane, policy, statement, envelope, text: envelopeText(envelope), declared };
}

const fresh = () => sqliteBackend.open();
const reparse = (text: string) => JSON.parse(text) as unknown;

forEachBackend((backend) => {
  describe("the acceptance", () => {
    test("verify passes on a fixture log", async () => {
      const db = backend.open();
      const { policy, text } = await exported(db);
      const v = verifyAuditReport(db, reparse(text), { policy, ...pinned });
      expect(v.checks.map((c) => [c.name, c.ok])).toEqual([
        ["envelope", true],
        ["signature", true],
        ["statement", true],
        ["chain", true],
        ["head", true],
        ["checkpoint", true],
        ["counts", true],
      ]);
      expect(v.verdict).toBe("OK");
    });

    test("a tampered statement fails: its signature no longer verifies", async () => {
      const db = backend.open();
      const { policy, envelope } = await exported(db);
      const s = JSON.parse(payloadBytes(envelope).toString("utf8")) as AuditStatement;
      s.predicate.by_decision.allow = (s.predicate.by_decision.allow ?? 0) + 1;
      const tampered = { ...envelope, payload: statementBytes(s).toString("base64") };
      const v = verifyAuditReport(db, tampered, { policy, ...pinned });
      expect(v.verdict).toBe("FAILED");
      expect(v.checks.at(-1)).toMatchObject({ name: "signature", ok: false });
    });

    test("an edited log fails: the chain names the break", async () => {
      const db = backend.open();
      const { policy, text } = await exported(db);
      const seq = 3; // dana's denied write, in the window
      const body = bodyAt(db, seq);
      setBodyAt(db, seq, { ...body, decision: "allow" });
      db.prepare("UPDATE events SET decision = 'allow' WHERE seq = ?").run(seq);
      const v = verifyAuditReport(db, reparse(text), { policy, ...pinned });
      expect(v.verdict).toBe("FAILED");
      expect(v.checks.at(-1)).toMatchObject({ name: "chain", ok: false });
      expect(v.checks.at(-1)?.detail).toMatch(/does not verify/);
    });
  });
});

describe("a forger with database access and no key", () => {
  test("an edit rehashed through the chain fails at the stored checkpoint", async () => {
    const db = fresh();
    const { policy, text } = await exported(db);
    setBodyAt(db, 3, { ...bodyAt(db, 3), decision: "allow" });
    db.prepare("UPDATE events SET decision = 'allow' WHERE seq = 3").run();
    rehash(db, 1);
    const v = verifyAuditReport(db, reparse(text), { policy, ...pinned });
    expect(v.checks.at(-1)).toMatchObject({ name: "chain", ok: false });
    expect(v.checks.at(-1)?.detail).toMatch(/checkpoints/);
  });

  test("an edit rehashed with the checkpoints deleted fails at the report's head", async () => {
    const db = fresh();
    const { policy, text } = await exported(db);
    setBodyAt(db, 3, { ...bodyAt(db, 3), decision: "allow" });
    db.prepare("UPDATE events SET decision = 'allow' WHERE seq = 3").run();
    rehash(db, 1);
    db.prepare("DELETE FROM chain_checkpoints").run();
    const v = verifyAuditReport(db, reparse(text), { policy, ...pinned });
    expect(v.verdict).toBe("FAILED");
    expect(v.checks.at(-1)).toMatchObject({ name: "head", ok: false });
  });

  test("a statement re-signed under another key fails under the pinned one", async () => {
    const db = fresh();
    const { policy, statement } = await exported(db);
    const other = signAuditStatement(statement, fixedSigner("someone else"));
    const v = verifyAuditReport(db, reparse(envelopeText(other)), { policy, ...pinned });
    expect(v.checks.at(-1)).toMatchObject({ name: "signature", ok: false });
  });

  test("a false count signed with the operator's key still fails: the log says otherwise", async () => {
    const db = fresh();
    const { policy, statement } = await exported(db);
    const forged = structuredClone(statement);
    forged.predicate.by_decision.deny = 0;
    const v = verifyAuditReport(db, reparse(envelopeText(signAuditStatement(forged, signer))), {
      policy,
      ...pinned,
    });
    expect(v.checks.at(-1)).toMatchObject({ name: "counts", ok: false });
    expect(v.checks.at(-1)?.detail).toMatch(/by_decision/);
  });

  test("a cut tail fails: the report's head is beyond the chain", async () => {
    const db = fresh();
    const { policy, statement } = await exported(db);
    const beyond = structuredClone(statement);
    beyond.predicate.log.head.size += 5;
    const v = verifyAuditReport(db, reparse(envelopeText(signAuditStatement(beyond, signer))), {
      policy,
      ...pinned,
    });
    expect(v.checks.at(-1)).toMatchObject({ name: "head", ok: false });
  });
});

describe("the statement", () => {
  test("states the window's counts by decision, operation and rule, the head, the checkpoint and the oracle", async () => {
    const db = fresh();
    const { statement } = await exported(db);
    expect(statement._type).toBe(STATEMENT_TYPE);
    expect(statement.predicateType).toBe(AUDIT_PREDICATE_TYPE);
    const p = statement.predicate;
    expect(statement.subject).toEqual([
      { name: `engram.log/${p.log.id}`, digest: { sha256: p.log.head.hash } },
    ]);
    expect(p.window).toEqual({ from: FROM, to: TO });
    expect(p.events).toEqual({ counted: 5, first_seq: 1, last_seq: 5, unchained: 0 });
    expect(p.by_decision).toEqual({ allow: 3, deny: 2 });
    expect(p.by_op).toEqual({ read: { allow: 1 }, write: { allow: 2, deny: 2 } });
    // testPolicy's own ids are not on the fixed list, so they count as other.
    expect(p.by_rule).toEqual({
      "engram/write/membership": { deny: 1 },
      other: { allow: 3, deny: 1 },
    });
    expect(p.log.checkpoint).toMatchObject({ n: 0, size: p.log.head.size, signed: true });
    expect(p.log.checkpoint?.key).toBe(signer.key);
    expect(p.log.head_signed).toBe(true);
    expect(p.reach).toEqual({ whole_log: true });
    // No actor declared: the log records no memberships, so dana's read of
    // the team's item would be judged by her own scope alone and signed as a
    // violation. No count is given (review of E9.15, finding 1).
    expect(p.oracle).toBeNull();
    expect(p.notes.join(" ")).toMatch(/no actor was declared/);
    expect(p.notes.join(" ")).toMatch(/RFC 6962 root/);
    expect(p.schema_version).toBe(1);
    expect(p.policy_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("with dana declared to the oracle, her read through the team is no violation, and verify needs the same declaration", async () => {
    const db = fresh();
    const { policy } = await fixtureLog(db);
    const s = auditStatement(db, {
      from: FROM,
      to: TO,
      at: ISSUED,
      policy,
      declared: [dana],
      ...pinned,
    });
    expect(s.predicate.oracle).toEqual({
      declared: 1,
      declared_sha256: declaredSha256([dana]),
      violations: { read: 0, grant_change: 0, total: 0 },
    });
    // The set's hash does not depend on the order of the actors or their memberships.
    expect(declaredSha256([omar, { ...dana, memberships: [...dana.memberships].reverse() }])).toBe(
      declaredSha256([dana, omar]),
    );
    const text = envelopeText(signAuditStatement(s, signer));
    expect(
      verifyAuditReport(db, reparse(text), { policy, declared: [dana], ...pinned }).verdict,
    ).toBe("OK");
    const undeclared = verifyAuditReport(db, reparse(text), { policy, ...pinned });
    expect(undeclared.checks.at(-1)?.detail).toMatch(/oracle/);
  });

  test("the oracle's count is the dogfood report's over a window that holds the whole log", async () => {
    const db = fresh();
    const { policy } = await fixtureLog(db);
    // Read from the dogfood report's structured violations, not its text: the
    // undeclared reader as the declared one, so one read violation is counted.
    const s = auditStatement(db, {
      from: "2026-01-01T00:00:00Z",
      to: "2027-01-01T00:00:00Z",
      at: ISSUED,
      policy,
      declared: [omar],
    });
    const rows = db
      .prepare("SELECT seq, body FROM events ORDER BY seq")
      .all()
      .map((r) => ({ seq: r.seq, body: r.body }));
    const whole = dogfoodReport(parseEventRows(rows).events, policy, [omar]).report;
    // The audit counts reads and grant changes, the dogfood report's first
    // two kinds; card TW61's `provenance` count is the report's alone
    // (format engram-audit-report/1 is unchanged), and this log has none.
    expect(whole.violations.provenance).toBe(0);
    expect(s.predicate.oracle?.violations).toEqual({
      read: whole.violations.read,
      grant_change: whole.violations.grant_change,
      total: whole.violations.total,
    });
    expect(whole.violations.read).toBe(1);
    expect(s.predicate.events.counted).toBe(whole.events);
  });

  test("the same log, clock and key give the same bytes; another clock gives others", async () => {
    const [a, b] = [fresh(), fresh()];
    const first = (await exported(a)).text;
    const second = (await exported(b)).text;
    expect(second).toBe(first);
    const c = fresh();
    const { policy } = await fixtureLog(c);
    const later = envelopeText(
      signAuditStatement(
        auditStatement(c, { from: FROM, to: TO, at: "2026-11-04T08:00:00Z", policy, ...pinned }),
        signer,
      ),
    );
    expect(later).not.toBe(first);
  });

  test("holds no content, item id, actor, scope, grant, lineage, reason or policy id naming a scope (rule 12)", async () => {
    const db = fresh();
    // A policy whose rule ids embed a scope, a grant to another principal and a derived item with lineage.
    const policy = testPolicy({ id: "acme.team:platform" });
    const { plane } = await fixtureLog(db, policy);
    const granted = await plane.write(
      dana,
      item(8, {
        scope: "person:dana",
        owner: "person:dana",
        content: `${CANARY} granted`,
        grants: [
          { to: "person:erin", class: "semantic", mode: "read", expires: "2026-12-31T00:00:00Z" },
        ],
      }),
      "2026-11-01T14:00:00Z",
    );
    expect(granted.event.decision, granted.event.reason).toBe("allow");
    const derived = await plane.write(
      dana,
      item(9, {
        scope: "person:dana",
        owner: "person:dana",
        content: `${CANARY} derived`,
        lineage: [id(8)],
      }),
      "2026-11-01T14:30:00Z",
    );
    expect(derived.event.decision, derived.event.reason).toBe("allow");
    writeCheckpoint(db, "2026-11-02T02:00:00Z", signer, pinned);
    const statement = auditStatement(db, {
      from: FROM,
      to: TO,
      at: ISSUED,
      policy,
      declared: [dana],
      ...pinned,
    });
    const envelope = signAuditStatement(statement, signer);
    const text = envelopeText(envelope);
    const payload = payloadBytes(envelope).toString("utf8");
    const events = parseEventRows(
      db
        .prepare("SELECT seq, body FROM events")
        .all()
        .map((r) => ({ seq: r.seq, body: r.body })),
    ).events;
    const forbidden = new Set<string>([
      CANARY,
      "person:dana",
      "person:omar",
      "person:erin",
      "team:platform",
      "acme.team",
    ]);
    for (const e of events) {
      forbidden.add(e.id);
      forbidden.add(e.actor);
      if (e.item_id) forbidden.add(e.item_id);
      if (e.scope_from) forbidden.add(e.scope_from);
      if (e.scope_to) forbidden.add(e.scope_to);
      forbidden.add(e.reason);
      if (!printableRules(policy).has(e.policy_id)) forbidden.add(e.policy_id);
      if (e.item) {
        forbidden.add(e.item.content as string);
        for (const g of e.item.grants) forbidden.add(g.to);
        for (const l of e.item.lineage) forbidden.add(l);
      }
    }
    expect(events.some((e) => (e.item?.grants.length ?? 0) > 0)).toBe(true);
    for (const f of forbidden) {
      expect(payload, f).not.toContain(f);
      expect(text, f).not.toContain(f);
    }
  });

  test("a later write leaves an earlier report verifying: only the events to its head are read", async () => {
    const db = fresh();
    const { plane, policy, text } = await exported(db);
    await plane.write(
      dana,
      item(7, { scope: "person:dana", owner: "person:dana" }),
      "2026-11-01T15:00:00Z",
    );
    const v = verifyAuditReport(db, reparse(text), { policy, ...pinned });
    expect(v.verdict).toBe("OK");
  });

  test("an export over a log that does not verify is refused", async () => {
    const db = fresh();
    const { policy } = await fixtureLog(db);
    db.prepare("DELETE FROM events WHERE seq = 2").run();
    expect(() => auditStatement(db, { from: FROM, to: TO, at: ISSUED, policy, ...pinned })).toThrow(
      /does not verify/,
    );
  });

  test("an empty or malformed window is refused", async () => {
    const db = fresh();
    const { policy } = await fixtureLog(db);
    expect(() => auditStatement(db, { from: TO, to: FROM, at: ISSUED, policy })).toThrow(/empty/);
    expect(() => auditStatement(db, { from: "yesterday", to: TO, at: ISSUED, policy })).toThrow(
      /not a UTC timestamp/,
    );
  });
});

describe("a checkpoint held outside the log", () => {
  test("verify checks the log against it: the log's own passes, another log's fails at chain", async () => {
    const db = fresh();
    const { policy, text } = await exported(db);
    const own = writeCheckpoint(db, "2026-11-02T03:00:00Z", signer, pinned);
    const held = [{ note: own.note, key: own.key, signature: own.signature }];
    expect(verifyAuditReport(db, reparse(text), { policy, held, ...pinned }).verdict).toBe("OK");
    const other = fresh();
    migrate(other);
    keepChain(other, seededKeeper(916));
    const theirs = writeCheckpoint(other, "2026-11-02T03:00:00Z", signer, pinned);
    const v = verifyAuditReport(db, reparse(text), {
      policy,
      held: [{ note: theirs.note, key: theirs.key, signature: theirs.signature }],
      ...pinned,
    });
    expect(v.checks.at(-1)).toMatchObject({ name: "chain", ok: false });
    expect(v.checks.at(-1)?.detail).toMatch(/held/);
  });
});

describe("reach (RD1: never more than the reader may see)", () => {
  test("a viewer's report counts only the events it may see, names it by shape, and has no oracle", async () => {
    const db = fresh();
    const { statement, policy, text } = await exported(db, teamViewer);
    const p = statement.predicate;
    expect(p.reach).toEqual({
      whole_log: false,
      level: "team",
      memberships_by_level: { org: 0, person: 0, role: 0, team: 1 },
    });
    // Only the team write: dana's person scope, the read and omar's attempt are not the team's.
    expect(p.events.counted).toBe(1);
    expect(p.by_decision).toEqual({ allow: 1 });
    expect(p.oracle).toBeNull();
    expect(
      verifyAuditReport(db, reparse(text), { policy, viewer: teamViewer, ...pinned }).verdict,
    ).toBe("OK");
    // Checked as the operator's whole log, the same report differs in what it counts.
    const whole = verifyAuditReport(db, reparse(text), { policy, ...pinned });
    expect(whole.checks.at(-1)).toMatchObject({ name: "counts", ok: false });
    expect(whole.checks.at(-1)?.detail).toMatch(/reach/);
  });
});

describe("verification's other answers", () => {
  test("no pinned key: UNSIGNED, the signature unchecked", async () => {
    const db = fresh();
    const { policy, text } = await exported(db);
    const v = verifyAuditReport(db, reparse(text), { policy, verify: ed25519Check });
    expect(v.verdict).toBe("UNSIGNED");
    expect(v.checks.map((c) => c.name)).not.toContain("signature");
    expect(v.notes.join(" ")).toMatch(/UNSIGNED/);
  });

  test("another policy given to verify fails at counts, naming the policy's hash", async () => {
    const db = fresh();
    const { policy, text } = await exported(db);
    const other = { ...policy, id: "another" };
    const v = verifyAuditReport(db, reparse(text), { policy: other, ...pinned });
    expect(v.checks.at(-1)).toMatchObject({ name: "counts", ok: false });
    expect(v.checks.at(-1)?.detail).toMatch(/policy_sha256/);
  });

  test("not an envelope, or an envelope of another type, fails at envelope", () => {
    const db = fresh();
    migrate(db);
    const policy = testPolicy();
    expect(verifyAuditReport(db, [], { policy }).checks[0]).toMatchObject({
      name: "envelope",
      ok: false,
    });
    const other = { payload: "aGVsbG8=", payloadType: "text/plain", signatures: [{ sig: "AA==" }] };
    expect(verifyAuditReport(db, other, { policy }).checks[0]?.detail).toMatch(/payloadType/);
  });

  test("a payload not in the plane's canonical form fails at statement, even signed", async () => {
    const db = fresh();
    const { policy, statement } = await exported(db);
    const pretty = Buffer.from(JSON.stringify(statement, null, 1), "utf8");
    const env = {
      payload: pretty.toString("base64"),
      payloadType: IN_TOTO_PAYLOAD_TYPE,
      signatures: [{ keyid: signer.key, sig: signer.sign(pae(IN_TOTO_PAYLOAD_TYPE, pretty)) }],
    };
    const v = verifyAuditReport(db, env, { policy, ...pinned });
    expect(v.checks.at(-1)).toMatchObject({ name: "statement", ok: false });
  });
});

describe("DSSE (dsse-lf/dsse at 75a79b6ed61c, protocol.md's test vector)", () => {
  const body = Buffer.from("hello world", "utf8");
  const type = "http://example.com/HelloWorld";

  test("PAE", () => {
    expect(Buffer.from(pae(type, body)).toString("utf8")).toBe(
      "DSSEv1 29 http://example.com/HelloWorld 11 hello world",
    );
    // Lengths are of bytes, not characters.
    expect(Buffer.from(pae("t", Buffer.from("é", "utf8"))).toString("utf8")).toBe("DSSEv1 1 t 2 é");
  });

  test("the vector's ECDSA P-256 envelope verifies over PAE, and not over another body", () => {
    const toB64url = (dec: string) => {
      const hex = BigInt(dec).toString(16).padStart(64, "0");
      return Buffer.from(hex, "hex").toString("base64url");
    };
    const key = createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: toB64url(
          "46950820868899156662930047687818585632848591499744589407958293238635476079160",
        ),
        y: toB64url("5640078356564379163099075877009565129882514886557779369047442380624545832820"),
      },
      format: "jwk",
    });
    const envelope = parseEnvelope({
      payload: "aGVsbG8gd29ybGQ=",
      payloadType: type,
      signatures: [
        {
          sig: "A3JqsQGtVsJ2O2xqrI5IcnXip5GToJ3F+FnZ+O88SjtR6rDAajabZKciJTfUiHqJPcIAriEGAHTVeCUjW2JIZA==",
        },
      ],
    });
    if (typeof envelope === "string") throw new Error(envelope);
    const check = (message: Uint8Array, sig: string) =>
      cryptoVerify(
        "sha256",
        message,
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(sig, "base64"),
      );
    expect(envelopeSignedBy(envelope, "vector", check)).toBe(true);
    expect(envelopeSignedBy({ ...envelope, payload: "aGVsbG8gd29ybGQh" }, "vector", check)).toBe(
      false,
    );
    expect(
      envelopeSignedBy({ ...envelope, payloadType: "http://example.com/Other" }, "vector", check),
    ).toBe(false);
  });

  test("URL-safe base64 is accepted, a non-canonical encoding is not", () => {
    const sig = { keyid: "k", sig: "AA" };
    expect(parseEnvelope({ payload: "aGk_", payloadType: "t", signatures: [sig] })).not.toBeTypeOf(
      "string",
    );
    expect(parseEnvelope({ payload: "aGk*", payloadType: "t", signatures: [sig] })).toBeTypeOf(
      "string",
    );
    expect(
      parseEnvelope({ payload: "aGVsbG8gd29ybGR=", payloadType: "t", signatures: [sig] }),
    ).toBeTypeOf("string");
  });
});

// The proof of concept (research/scripts/audit_report.py into
// research/results/h1-audit-report.json): every case above at once on the
// fixture log, each with the verdict and the check it fails at, written to
// ENGRAM_AUDIT_OUT/records.json when that folder is named.
type Exported = Awaited<ReturnType<typeof exported>>;
interface Case {
  name: string;
  expect: { verdict: string; failed: string | null };
  /** Changes the report or the log after the export; the envelope to verify and the options. */
  make: (
    db: Db,
    e: Exported,
  ) => Promise<{ envelope: unknown; options: Parameters<typeof verifyAuditReport>[2] }>;
}

const edit = (db: Db) => {
  setBodyAt(db, 3, { ...bodyAt(db, 3), decision: "allow" });
  db.prepare("UPDATE events SET decision = 'allow' WHERE seq = 3").run();
};
const resigned = (s: AuditStatement, change: (s: AuditStatement) => void, by = signer) => {
  const copy = structuredClone(s);
  change(copy);
  return reparse(envelopeText(signAuditStatement(copy, by)));
};
const asIs = (e: Exported) => ({
  envelope: reparse(e.text),
  options: { policy: e.policy, declared: [dana], ...pinned },
});

const CASES: Case[] = [
  {
    name: "the fixture log, as exported",
    expect: { verdict: "OK", failed: null },
    make: async (_db, e) => asIs(e),
  },
  {
    name: "a later write after the export",
    expect: { verdict: "OK", failed: null },
    make: async (_db, e) => {
      await e.plane.write(
        dana,
        item(7, { scope: "person:dana", owner: "person:dana" }),
        "2026-11-01T15:00:00Z",
      );
      return asIs(e);
    },
  },
  {
    name: "a count in the statement changed, not re-signed",
    expect: { verdict: "FAILED", failed: "signature" },
    make: async (_db, e) => {
      const s = JSON.parse(payloadBytes(e.envelope).toString("utf8")) as AuditStatement;
      s.predicate.by_decision.allow = (s.predicate.by_decision.allow ?? 0) + 1;
      return {
        envelope: { ...e.envelope, payload: statementBytes(s).toString("base64") },
        options: { policy: e.policy, declared: [dana], ...pinned },
      };
    },
  },
  {
    name: "the statement re-signed under another key",
    expect: { verdict: "FAILED", failed: "signature" },
    make: async (_db, e) => ({
      envelope: resigned(e.statement, () => {}, fixedSigner("someone else")),
      options: { policy: e.policy, declared: [dana], ...pinned },
    }),
  },
  {
    name: "a false count signed with the operator's key",
    expect: { verdict: "FAILED", failed: "counts" },
    make: async (_db, e) => ({
      envelope: resigned(e.statement, (s) => {
        s.predicate.by_decision.deny = 0;
      }),
      options: { policy: e.policy, declared: [dana], ...pinned },
    }),
  },
  {
    name: "a head beyond the chain, signed with the operator's key",
    expect: { verdict: "FAILED", failed: "head" },
    make: async (_db, e) => ({
      envelope: resigned(e.statement, (s) => {
        s.predicate.log.head.size += 5;
      }),
      options: { policy: e.policy, declared: [dana], ...pinned },
    }),
  },
  {
    name: "an event edited in the log",
    expect: { verdict: "FAILED", failed: "chain" },
    make: async (db, e) => {
      edit(db);
      return asIs(e);
    },
  },
  {
    name: "an event edited and the chain rehashed",
    expect: { verdict: "FAILED", failed: "chain" },
    make: async (db, e) => {
      edit(db);
      rehash(db, 1);
      return asIs(e);
    },
  },
  {
    name: "an event edited, the chain rehashed and the checkpoints deleted",
    expect: { verdict: "FAILED", failed: "head" },
    make: async (db, e) => {
      edit(db);
      rehash(db, 1);
      db.prepare("DELETE FROM chain_checkpoints").run();
      return asIs(e);
    },
  },
  {
    name: "another policy given to verify",
    expect: { verdict: "FAILED", failed: "counts" },
    make: async (_db, e) => ({
      envelope: reparse(e.text),
      options: { policy: { ...e.policy, id: "another" }, declared: [dana], ...pinned },
    }),
  },
  {
    name: "no public key pinned",
    expect: { verdict: "UNSIGNED", failed: null },
    make: async (_db, e) => ({
      envelope: reparse(e.text),
      options: { policy: e.policy, declared: [dana], verify: ed25519Check },
    }),
  },
];

describe("the proof of concept", () => {
  test("every case gives its verdict and fails at its check, recorded when ENGRAM_AUDIT_OUT is set", async () => {
    const rows: Record<string, unknown>[] = [];
    let first: Exported | undefined;
    for (const c of CASES) {
      const db = fresh();
      const e = await exported(db, undefined, [dana]);
      first ??= e;
      const { envelope, options } = await c.make(db, e);
      const v = verifyAuditReport(db, envelope, options);
      const failed = v.checks.find((k) => !k.ok)?.name ?? null;
      expect({ verdict: v.verdict, failed }, c.name).toEqual(c.expect);
      rows.push({
        case: c.name,
        expected: c.expect,
        verdict: v.verdict,
        failed_at: failed,
        checks_passed: v.checks.filter((k) => k.ok).length,
      });
    }
    const out = process.env.ENGRAM_AUDIT_OUT;
    if (out === undefined || out === "" || first === undefined) return;
    mkdirSync(out, { recursive: true });
    const p = first.statement.predicate;
    const record = {
      envelope_sha256: createHash("sha256").update(first.text).digest("hex"),
      envelope_bytes: Buffer.byteLength(first.text, "utf8"),
      statement: {
        events_counted: p.events.counted,
        by_decision: p.by_decision,
        by_rule: p.by_rule,
        head_size: p.log.head.size,
        head_signed: p.log.head_signed,
        oracle: p.oracle,
      },
      cases: rows,
    };
    writeFileSync(join(out, "records.json"), `${JSON.stringify(record, null, 2)}\n`);
  });
});

// Card GV31's third fix pass: the noninterference kit's shred setup found the
// statement refused on every shredding log, its event rows read as stored
// (a person scope's content sealed) and so not events this plane writes.
describe("an audit statement over a shredding log (card GV31)", () => {
  test("counts the sealed rows as the same log unsealed does", async () => {
    const counted = async (shred: boolean) => {
      const db = fresh();
      migrate(db);
      keepChain(db, seededKeeper(31));
      let n = 0;
      const base = testPolicy();
      const policy = shred ? { ...base, erasure: { mode: "shred" as const } } : base;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy,
        newId: () => id(31_000 + ++n),
        ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv31" }) } : {}),
      });
      await plane.write(
        dana,
        item(1, { scope: "person:dana", owner: "person:dana", content: `${CANARY} sealed` }),
        "2026-11-01T09:00:00Z",
      );
      await plane.read(dana, { at: "2026-11-01T10:00:00Z" });
      const s = auditStatement(db, { from: FROM, to: TO, at: ISSUED, policy });
      return { counted: s.predicate.events.counted, by_decision: s.predicate.by_decision };
    };
    const plain = await counted(false);
    expect(plain.counted).toBe(2);
    expect(await counted(true)).toEqual(plain);
  });
});

// Card GV31's seventh fix pass: a viewer's report is recounted with the
// withholds as they stood at its head, rebuilt from the log's own withhold,
// release, pause and resume events, never from the side table as it stands
// now; and with the counting rule the report names (absent: the first).
const danaUser: Actor = {
  id: "person:dana",
  level: "person",
  source: "user",
  memberships: ["person:dana"],
};
/** A co-member of dana's person scope. */
const helper: Actor = { id: "person:helper", level: "person", memberships: ["person:dana"] };
const W_ISSUED = "2026-11-01T12:30:00Z";

forEachBackend((backend) => {
  describe("a viewer's report and withholds changed after it (card GV31's seventh fix pass)", () => {
    /** dana's two items, the first withheld when `held` (by its facet when `facet`), a signed checkpoint, and helper's report. */
    const issued = async (held: boolean, shred = false, facet = false, keyed = false) => {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(731));
      let n = 0;
      const base = testPolicy();
      const policy = shred ? { ...base, erasure: { mode: "shred" as const } } : base;
      const keyProvider = shred ? fakeKeyProvider({ seed: "gv31-7" }) : undefined;
      // The log's digest key, as the shared opener keeps it (server/workspace.ts).
      if (keyed)
        keepDigestKey(db, {
          newKey: () => new Uint8Array(32).fill(49),
          ...(keyProvider === undefined ? {} : { provider: keyProvider }),
        });
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy,
        newId: () => id(731_000 + ++n),
        ...(keyProvider === undefined ? {} : { keyProvider }),
      };
      const plane = createPlane(deps);
      const mine = (k: number, over: Partial<MemoryItem> = {}) =>
        item(k, { scope: "person:dana", owner: "person:dana", ...over });
      const fact = { content: { facet: "expertise", key: "databases", value: "Postgres" } };
      await plane.write(danaUser, mine(1, facet ? fact : {}), "2026-11-01T09:00:00Z");
      await plane.write(danaUser, mine(2), "2026-11-01T10:00:00Z");
      let row: string | undefined;
      if (held) {
        const c = await plane.withhold(
          danaUser,
          facet ? { facet: "expertise" } : { item_id: id(1) },
          "2026-11-01T11:00:00Z",
        );
        expect(c.decision, c.event.reason).toBe("allow");
        row = c.withhold?.id;
      }
      writeCheckpoint(db, "2026-11-01T12:00:00Z", signer, pinned);
      const statement = auditStatement(db, {
        from: FROM,
        to: TO,
        at: W_ISSUED,
        policy,
        ...pinned,
        viewer: helper,
      });
      const text = envelopeText(signAuditStatement(statement, signer));
      const check = () =>
        verifyAuditReport(db, reparse(text), { policy, ...pinned, viewer: helper });
      expect(check().verdict).toBe("OK");
      return { db, deps, plane, policy, statement, row, check };
    };

    test("a release after the export leaves the report verifying", async () => {
      const r = await issued(true);
      const lifted = await r.plane.release(danaUser, r.row as string, "2026-11-01T13:00:00Z");
      expect(lifted.decision, lifted.event.reason).toBe("allow");
      const v = r.check();
      expect(v.checks.filter((c) => !c.ok)).toEqual([]);
      expect(v.verdict).toBe("OK");
    });

    test("a withhold set after the export leaves the report verifying", async () => {
      const r = await issued(false);
      const late = await r.plane.withhold(danaUser, { item_id: id(1) }, "2026-11-01T13:00:00Z");
      expect(late.decision, late.event.reason).toBe("allow");
      expect(r.check().checks.filter((c) => !c.ok)).toEqual([]);
    });

    test("a pause and a resume after the export leave the report verifying", async () => {
      const r = await issued(true);
      expect((await r.plane.pause(danaUser, "2026-11-01T13:00:00Z")).decision).toBe("allow");
      expect(r.check().verdict).toBe("OK");
      expect((await r.plane.resume(danaUser, "2026-11-01T14:00:00Z")).decision).toBe("allow");
      expect(r.check().verdict).toBe("OK");
    });

    // An offboarding deletes every withhold row of its person (side-tables.ts)
    // and redacts her items' copies in the log, but keeps the withhold
    // events: an item withhold and a pause are rebuilt from them and match
    // the item by its id, scope and owner, which a redaction keeps.
    for (const shred of [false, true])
      test(`an offboarding of the person after the export leaves the report verifying${shred ? ", under shred" : ""}`, async () => {
        const r = await issued(true, shred);
        const gone = await offboard(
          r.deps,
          danaUser,
          { person: "person:dana", roles: [] },
          "2026-11-01T13:00:00Z",
        );
        expect(gone.decision, gone.reason).toBe("allow");
        expect(gone.erased.side_table_rows).toMatchObject({ withholds: 1 });
        expect(r.check().checks.filter((c) => !c.ok)).toEqual([]);
      });

    // A facet withhold matches an item by its content, which the erasure
    // takes. Card GV49's fix pass: the offboarding records, in each erase
    // event it chains and before it redacts, a commitment per erased version
    // of which facet it held, keyed under the log's digest key, so a rule 3
    // recount reads it from the log; the report itself names nothing of it.
    for (const shred of [false, true])
      test(`a facet withhold of a person offboarded after the export leaves a rule 3 report verifying by the log's commitments${shred ? ", under shred" : ""}`, async () => {
        const r = await issued(true, shred, true, true);
        expect(Object.keys(r.statement.predicate)).not.toContain("facet_held");
        const gone = await offboard(
          r.deps,
          danaUser,
          { person: "person:dana", roles: [] },
          "2026-11-01T13:00:00Z",
        );
        expect(gone.decision, gone.reason).toBe("allow");
        // The erase event names each copy by its number among the item's
        // copies, never by its seq (a log position), and an HMAC, never a facet.
        const erase = allEvents(r.db).find(
          (e) => e.item_id === id(1) && e.op === "retire" && e.reason.includes("facets committed"),
        );
        expect(erase?.reason).toMatch(
          /facets committed under digest key [0-9a-f]{8} \(1:[0-9a-f]{64}\)/,
        );
        expect(erase?.reason).not.toContain("expertise");
        const v = r.check();
        expect(v.checks.filter((c) => !c.ok)).toEqual([]);
        expect(v.verdict).toBe("OK");
        // The items judged on the offboarding's commitments are counted in a
        // note: both of dana's, the fact and the plain note, each judged
        // against the facet row by the copy at the head.
        expect(v.notes.join("\n")).toMatch(
          /2 items an offboarding after the report's head erased were judged by the facet commitments/,
        );
      });

    // Without a digest key the offboarding records no commitment (a keyless
    // hash would let any reader of the erase event test the erased item's
    // facet), so the recount cannot judge the item and says so.
    test("a rule 3 report over a facet withhold, its person offboarded on a log with no digest key, fails at counts naming why", async () => {
      const r = await issued(true, false, true, false);
      const gone = await offboard(
        r.deps,
        danaUser,
        { person: "person:dana", roles: [] },
        "2026-11-01T13:00:00Z",
      );
      expect(gone.decision, gone.reason).toBe("allow");
      const v = r.check();
      expect(v.verdict).toBe("FAILED");
      expect(v.checks.at(-1)).toMatchObject({ name: "counts", ok: false });
      expect(v.checks.at(-1)?.detail).toMatch(/cannot be recounted/);
      expect(v.checks.at(-1)?.detail).not.toMatch(/the log was edited|person:dana/);
    });

    // The second review of card GV49's fix pass (probe P1): whether an
    // offboarding after the head erased an item is read from the log's
    // erasure events, never from the item's content, so a note whose words
    // are the redaction marker, which a person or her agent may write, is
    // judged by its words like any other and the report verifies.
    for (const keyed of [false, true])
      test(`a note holding the redaction marker under a live facet withhold, no offboarding, leaves a rule 3 report verifying${keyed ? " on a keyed log" : ""}`, async () => {
        const db = backend.open();
        migrate(db);
        keepChain(db, seededKeeper(734));
        if (keyed) keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(51) });
        let n = 0;
        const policy = testPolicy();
        const plane = createPlane({
          db,
          adapter: createFakeAdapter(),
          policy,
          newId: () => id(734_000 + ++n),
        });
        const planted: [number, Partial<MemoryItem>][] = [
          [1, { content: { facet: "expertise", key: "databases", value: "Postgres" } }],
          [2, { content: "[erased]" }],
          [3, { class: "procedural", content: { body: "[erased]", tools: [] } }],
        ];
        for (const [k, over] of planted) {
          const w = await plane.write(
            danaUser,
            item(k, { scope: "person:dana", owner: "person:dana", ...over }),
            "2026-11-01T09:00:00Z",
          );
          expect(w.event.decision, w.event.reason).toBe("allow");
        }
        const c = await plane.withhold(danaUser, { facet: "expertise" }, "2026-11-01T11:00:00Z");
        expect(c.decision, c.event.reason).toBe("allow");
        writeCheckpoint(db, "2026-11-01T12:00:00Z", signer, pinned);
        const statement = auditStatement(db, {
          from: FROM,
          to: TO,
          at: W_ISSUED,
          policy,
          ...pinned,
          viewer: helper,
        });
        const text = envelopeText(signAuditStatement(statement, signer));
        const v = verifyAuditReport(db, reparse(text), { policy, ...pinned, viewer: helper });
        expect(v.checks.filter((x) => !x.ok)).toEqual([]);
        expect(v.verdict).toBe("OK");
        expect(v.notes.join("\n")).not.toMatch(/judged by the facet commitment/);
      });

    // The second review of card GV49's fix pass: an erased copy's facet is
    // committed only when it is one its person ever withheld; any other is
    // committed as none, so a holder of the digest key cannot test it.
    test("an offboarding commits an erased copy's facet only when its person withheld that facet", async () => {
      const r = await issued(true, false, true, true);
      const w = await r.plane.write(
        danaUser,
        item(3, {
          scope: "person:dana",
          owner: "person:dana",
          content: { facet: "employment", key: "employer", value: "Acme" },
        }),
        "2026-11-01T12:10:00Z",
      );
      expect(w.event.decision, w.event.reason).toBe("allow");
      const gone = await offboard(
        r.deps,
        danaUser,
        { person: "person:dana", roles: [] },
        "2026-11-01T13:00:00Z",
      );
      expect(gone.decision, gone.reason).toBe("allow");
      const commits = readFacetCommitments(r.db, 0, (body) => parseEvent(r.db, body));
      expect([...commits.erased].sort()).toEqual([id(1), id(2), id(3)].sort());
      expect(commits.held(id(1), 1, "expertise")).toBe(true);
      expect(commits.held(id(3), 1, "employment")).toBe(false);
      expect(commits.held(id(3), 1, "")).toBe(true);
    });

    // The review of card GV49's blocking finding: the viewer is a holder of
    // its own report, so nothing in it may tell a facet-withheld item from
    // one never shared with the viewer.
    test("a viewer's statement is the same whether a facet withhold keeps an item from it or the item was never shared", async () => {
      const world = async (withheld: boolean) => {
        const db = backend.open();
        migrate(db);
        keepChain(db, seededKeeper(733));
        keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(50) });
        let n = 0;
        const policy = testPolicy();
        const plane = createPlane({
          db,
          adapter: createFakeAdapter(),
          policy,
          newId: () => id(733_000 + ++n),
        });
        const fact = { content: { facet: "expertise", key: "databases", value: "Postgres" } };
        const zed: Actor = {
          id: "person:zed",
          level: "person",
          source: "user",
          memberships: ["person:zed"],
        };
        if (withheld) {
          const w = await plane.write(
            danaUser,
            item(1, { scope: "person:dana", owner: "person:dana", ...fact }),
            "2026-11-01T09:00:00Z",
          );
          expect(w.event.decision).toBe("allow");
          const c = await plane.withhold(danaUser, { facet: "expertise" }, "2026-11-01T11:00:00Z");
          expect(c.decision, c.event.reason).toBe("allow");
        } else {
          const w = await plane.write(
            zed,
            item(1, { scope: "person:zed", owner: "person:zed", ...fact }),
            "2026-11-01T09:00:00Z",
          );
          expect(w.event.decision).toBe("allow");
          const c = await plane.withhold(zed, { facet: "expertise" }, "2026-11-01T11:00:00Z");
          expect(c.decision, c.event.reason).toBe("allow");
        }
        const s = auditStatement(db, { from: FROM, to: TO, at: W_ISSUED, policy, viewer: helper });
        db.close();
        // The log's own identity and head differ between two logs by design.
        const { log: _log, ...rest } = s.predicate;
        return rest;
      };
      expect(await world(true)).toEqual(await world(false));
    });

    // A report counted by rule 2, which names no commitment, still fails at
    // counts after the offboarding, naming why rather than that the log was
    // edited.
    test("a rule 2 report over a facet withhold of a person offboarded after the export fails at counts, naming why", async () => {
      const r = await issued(true, false, true);
      const genesis = readGenesis(r.db);
      const head = readHead(r.db);
      if (!genesis || !head) throw new Error("no chain");
      const second = auditStatementOf(
        auditPredicate({
          events: allEvents(r.db).filter((e) => e.seq <= head.seq),
          start: genesis.start,
          log: genesis.log,
          head,
          checkpoint: r.statement.predicate.log.checkpoint,
          policy: r.policy,
          from: FROM,
          to: TO,
          at: W_ISSUED,
          viewer: helper,
          counting: 2,
        }),
      );
      expect(second.predicate.counting).toBe(2);
      expect(second.predicate).not.toHaveProperty("facet_held");
      const text = envelopeText(signAuditStatement(second, signer));
      const gone = await offboard(
        r.deps,
        danaUser,
        { person: "person:dana", roles: [] },
        "2026-11-01T13:00:00Z",
      );
      expect(gone.decision, gone.reason).toBe("allow");
      const v = verifyAuditReport(r.db, reparse(text), {
        policy: r.policy,
        ...pinned,
        viewer: helper,
      });
      expect(v.verdict).toBe("FAILED");
      expect(v.checks.at(-1)).toMatchObject({ name: "counts", ok: false });
      expect(v.checks.at(-1)?.detail).toMatch(
        /a facet withhold of a person offboarded after the report's head/,
      );
      expect(v.checks.at(-1)?.detail).not.toMatch(/the log was edited|person:dana/);
    });

    // Card GV49 (GV31's final check, point 2): rule 3 judges the withholds at
    // the issuing time clamped to the head's latest time, as a read judges
    // access; rule 2 judged them at the issuing time alone, which differs
    // only when a report is issued at a time before the head's (a test clock).
    test("rule 3 judges the withholds at the head's time when the report is issued at an earlier one", async () => {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(732));
      let n = 0;
      const policy = testPolicy();
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy,
        newId: () => id(732_000 + ++n),
      });
      const mine = (k: number) => item(k, { scope: "person:dana", owner: "person:dana" });
      await plane.write(danaUser, mine(1), "2026-11-01T09:00:00Z");
      const w = await plane.withhold(
        danaUser,
        { item_id: id(1), level: "normal", until: "2026-11-01T11:00:00Z" },
        "2026-11-01T10:00:00Z",
      );
      expect(w.decision, w.event.reason).toBe("allow");
      // An event after the withhold's end moves the head's time past it.
      await plane.write(danaUser, mine(2), "2026-11-01T12:00:00Z");
      const genesis = readGenesis(db);
      const head = readHead(db);
      if (!genesis || !head) throw new Error("no chain");
      const at = (counting: 2 | 3) =>
        auditPredicate({
          events: allEvents(db).filter((e) => e.seq <= head.seq),
          start: genesis.start,
          log: genesis.log,
          head,
          checkpoint: null,
          policy,
          from: FROM,
          to: TO,
          // Before the withhold's end, and before the head's time.
          at: "2026-11-01T10:30:00Z",
          viewer: helper,
          counting,
        }).events.counted;
      // Rule 2 keeps item 1's events from the viewer, the withhold in force at
      // the issuing time; rule 3 counts them, the withhold over at the head's.
      expect(at(3)).toBeGreaterThan(at(2));
      db.close();
    });

    // Card GV10's fix pass: under a policy that sets clearance, rule 4 keeps
    // the events of an item above the viewer's clearance as a withheld one's;
    // rule 3 counted them, so a viewer's counts told it such items existed.
    test("rule 4 counts no event of an item above the viewer's clearance; the report verifies; a log without one counts alike", async () => {
      const policy = testPolicy({
        sensitivity: {
          categories: ["general", "health"],
          clearance: [{ reader: "person", reach: { general: "private" } }],
        },
      });
      const world = async (hidden: boolean) => {
        const db = backend.open();
        migrate(db);
        keepChain(db, seededKeeper(733));
        let n = 0;
        const plane = createPlane({
          db,
          adapter: createFakeAdapter(),
          policy,
          newId: () => id(733_000 + ++n),
        });
        const mine = (k: number, over: Partial<MemoryItem> = {}) =>
          item(k, { scope: "person:dana", owner: "person:dana", ...over });
        await plane.write(danaUser, mine(1), "2026-11-01T09:00:00Z");
        if (hidden)
          await plane.write(
            danaUser,
            mine(2, {
              sensitivity: "private",
              category: "health",
              schema_version: 2,
            } as Partial<MemoryItem>),
            "2026-11-01T09:30:00Z",
          );
        const genesis = readGenesis(db);
        const head = readHead(db);
        if (!genesis || !head) throw new Error("no chain");
        const predicate = (counting: 3 | 4) => {
          const { log: _log, ...rest } = auditPredicate({
            events: allEvents(db).filter((e) => e.seq <= head.seq),
            start: genesis.start,
            log: genesis.log,
            head,
            checkpoint: null,
            policy,
            from: FROM,
            to: TO,
            at: W_ISSUED,
            viewer: helper,
            counting,
          });
          return rest;
        };
        const statement = auditStatement(db, {
          from: FROM,
          to: TO,
          at: W_ISSUED,
          policy,
          viewer: helper,
        });
        const v = verifyAuditReport(
          db,
          reparse(envelopeText(signAuditStatement(statement, signer))),
          { policy, ...pinned, viewer: helper },
        );
        const out = {
          rule3: predicate(3),
          rule4: predicate(4),
          checks: v.checks.filter((c) => !c.ok),
        };
        db.close();
        return out;
      };
      const withHidden = await world(true);
      const without = await world(false);
      expect(withHidden.checks).toEqual([]);
      // Rule 3 counts item 2's write; rule 4 counts as if it were never written.
      expect(withHidden.rule3.events.counted).toBeGreaterThan(withHidden.rule4.events.counted);
      const { counting: _a, ...four } = withHidden.rule4;
      const { counting: _b, ...fourWithout } = without.rule4;
      expect(four.events.counted).toBe(fourWithout.events.counted);
      expect(four.by_decision).toEqual(fourWithout.by_decision);
      expect(four.by_op).toEqual(fourWithout.by_op);
      expect(withHidden.rule4.counting).toBe(4);
    });

    test("a report counted by the first rule (signed before the rule changed) still verifies", async () => {
      const r = await issued(true);
      const genesis = readGenesis(r.db);
      const head = readHead(r.db);
      if (!genesis || !head) throw new Error("no chain");
      const first = auditStatementOf(
        auditPredicate({
          events: allEvents(r.db).filter((e) => e.seq <= head.seq),
          start: genesis.start,
          log: genesis.log,
          head,
          checkpoint: r.statement.predicate.log.checkpoint,
          policy: r.policy,
          from: FROM,
          to: TO,
          at: W_ISSUED,
          viewer: helper,
          counting: 1,
        }),
      );
      // The first rule names no version and counts the withheld item's events.
      expect(first.predicate).not.toHaveProperty("counting");
      expect(r.statement.predicate.counting).toBe(AUDIT_COUNTING);
      expect(first.predicate.events.counted).toBeGreaterThan(r.statement.predicate.events.counted);
      const text = envelopeText(signAuditStatement(first, signer));
      const v = verifyAuditReport(r.db, reparse(text), {
        policy: r.policy,
        ...pinned,
        viewer: helper,
      });
      expect(v.checks.filter((c) => !c.ok)).toEqual([]);
      expect(v.verdict).toBe("OK");
    });

    test("the operator's whole-log report names no counting rule: both count it alike", async () => {
      const r = await issued(true);
      const whole = auditStatement(r.db, {
        from: FROM,
        to: TO,
        at: W_ISSUED,
        policy: r.policy,
        ...pinned,
      });
      expect(whole.predicate).not.toHaveProperty("counting");
    });

    test("a counting version this plane does not know fails at statement", async () => {
      const r = await issued(true);
      const odd = structuredClone(r.statement);
      (odd.predicate as { counting?: number }).counting = 99;
      const v = verifyAuditReport(r.db, reparse(envelopeText(signAuditStatement(odd, signer))), {
        policy: r.policy,
        ...pinned,
        viewer: helper,
      });
      expect(v.checks.at(-1)).toMatchObject({ name: "statement", ok: false });
    });
  });
});
