// Card E9.13's acceptance (ADR 0051): crypto-shredded erasure. The envelope
// copied from remnic's cipher (seal.ts), the sealed content of a person scope
// (sealed.ts), and the plane under `erasure.mode: shred`: content sealed in
// the log's own tables on write, opened for every reader, the key destroyed
// and recorded at offboarding, and nothing changed under the default,
// redaction. The fake provider's bytes are seeded and every time is passed in.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Adapter } from "../../../src/adapter.ts";
import { dataKeyState, ensureDataKey } from "../../../src/crypto/keys.ts";
import {
  ENVELOPE_HEADER_SIZE,
  ENVELOPE_VERSION,
  IV_LENGTH,
  open,
  parseEnvelope,
  SealError,
  seal,
  syntheticIv,
} from "../../../src/crypto/seal.ts";
import {
  contentAad,
  isSealed,
  openEvent,
  openItem,
  SEALED_PREFIX,
  sealedContent,
  UNOPENABLE,
  useSealing,
} from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, currentItems, rebuild } from "../../../src/events.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { REDACTED } from "../../../src/log/redact.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { SHREDDED_SCOPE_ID } from "../../../src/plane/write.ts";
import {
  type Actor,
  createPlane,
  InvalidCallError,
  OFFBOARD_REPORT_ID,
  offboard,
  type PlaneDeps,
} from "../../../src/plane.ts";
import { exportCedar } from "../../../src/policy/cedar.ts";
import { notBuiltOptions } from "../../../src/policy/options.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { seededKeeper } from "../../helpers/chain.ts";
import { id, item, testPolicy } from "../plane/helpers.ts";

const KEY = new Uint8Array(32).fill(1);
const OTHER = new Uint8Array(32).fill(2);
const AAD = new TextEncoder().encode("aad");
const bytes = (s: string) => new TextEncoder().encode(s);

describe("the envelope (seal.ts, copied from remnic's cipher)", () => {
  test("seals and opens, with the version byte first and a 29-byte header", () => {
    const env = seal(KEY, bytes("Dana is allergic to peanuts."), { aad: AAD });
    expect(env[0]).toBe(ENVELOPE_VERSION);
    expect(ENVELOPE_HEADER_SIZE).toBe(29);
    expect(env.length).toBe(ENVELOPE_HEADER_SIZE + 28);
    expect(open(KEY, env, { aad: AAD }).toString("utf8")).toBe("Dana is allergic to peanuts.");
    expect(env.toString("latin1")).not.toContain("peanuts");
  });

  test("a known answer pins the bytes: the format, the subkeys and the synthetic IV", () => {
    expect(seal(KEY, bytes("engram"), { aad: AAD }).toString("hex")).toBe(KNOWN);
  });

  test("the IV is synthetic: one plaintext and associated data give one envelope, another gives another IV", () => {
    const a = seal(KEY, bytes("x"), { aad: AAD });
    expect(seal(KEY, bytes("x"), { aad: AAD }).equals(a)).toBe(true);
    const iv = (e: Buffer) => parseEnvelope(e).iv.toString("hex");
    expect(iv(seal(KEY, bytes("y"), { aad: AAD }))).not.toBe(iv(a));
    expect(iv(seal(KEY, bytes("x"), { aad: bytes("other") }))).not.toBe(iv(a));
    expect(iv(seal(OTHER, bytes("x"), { aad: AAD }))).not.toBe(iv(a));
    expect(syntheticIv(KEY, bytes("x"), AAD).length).toBe(IV_LENGTH);
    // The associated data's length is hashed: moving a byte from it into the
    // plaintext changes the IV.
    expect(
      syntheticIv(KEY, bytes("ab"), bytes("c")).equals(syntheticIv(KEY, bytes("b"), bytes("ca"))),
    ).toBe(false);
  });

  test("every tampered byte, another key or another associated data fails to open, with one error", () => {
    const env = seal(KEY, bytes("secret"), { aad: AAD });
    for (let i = 0; i < env.length; i++) {
      const bad = Buffer.from(env);
      bad[i] = (bad[i] as number) ^ 1;
      expect(() => open(KEY, bad, { aad: AAD }), `byte ${i}`).toThrow(SealError);
    }
    expect(() => open(OTHER, env, { aad: AAD })).toThrow(SealError);
    expect(() => open(KEY, env, { aad: bytes("aae") })).toThrow(SealError);
    expect(() => open(KEY, env)).toThrow(SealError);
    expect(() => open(KEY, env.subarray(0, ENVELOPE_HEADER_SIZE - 1), { aad: AAD })).toThrow(
      SealError,
    );
    expect(() => seal(new Uint8Array(16), bytes("x"))).toThrow(SealError);
    expect(() => seal(KEY, bytes("x"), { iv: new Uint8Array(8) })).toThrow(SealError);
  });
});

const ALICE = "person:alice";
const at = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
const alice: Actor = {
  id: ALICE,
  level: "person",
  memberships: [ALICE, "team:core"],
  source: "user",
};
const reviewer: Actor = {
  id: "person:rev",
  level: "person",
  memberships: ["person:rev", ALICE, "team:core"],
  source: "user",
};

const shredPolicy = (over: Partial<Policy> = {}): Policy =>
  ({ ...testPolicy(over), erasure: { mode: "shred" } }) as Policy;

function planeOn(db: Db, policy: Policy, adapter: Adapter = createFakeAdapter(), withKeys = true) {
  migrate(db);
  let n = 0;
  const provider = fakeKeyProvider();
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    newId: () => id(900_000 + ++n),
    ...(withKeys ? { keyProvider: provider } : {}),
  };
  return { deps, plane: createPlane(deps), provider };
}

const note = (n: number, content: MemoryItem["content"], over: Partial<MemoryItem> = {}) =>
  item(n, { scope: ALICE, owner: ALICE, content, ...over } as Partial<MemoryItem>);

/** Every stored body of the log's own tables, as text. */
const storedText = (db: Db) =>
  [...db.prepare("SELECT body FROM events").all(), ...db.prepare("SELECT body FROM items").all()]
    .map((r) => String(r.body))
    .join("\n");

describe("sealed content (sealed.ts)", () => {
  forEachBackend((backend) => {
    test("an item's content of each shape seals into its own shape and opens again; the id and scope are bound", () => {
      const db = backend.open();
      migrate(db);
      const provider = fakeKeyProvider();
      useSealing(db, provider, true);
      const key = ensureDataKey(db, provider, ALICE, at(1));
      const text = note(1, "a note");
      const object = note(2, { kind: "contact", phone: "555-0100" });
      const procedural = note(3, { body: "Run the check.", tools: ["bash"] }, {
        class: "procedural",
      } as Partial<MemoryItem>);
      for (const [it, plain] of [
        [text, "a note"],
        [object, "555-0100"],
        [procedural, "Run the check"],
      ] as const) {
        // As the plane stores it: sealed, with the mark only it sets.
        const sealed = {
          ...it,
          content: sealedContent(key, it),
          _sealed: true,
        } as unknown as MemoryItem;
        expect(JSON.stringify(sealed.content)).not.toContain(plain);
        if (it.class === "procedural")
          expect(sealed.content).toEqual({
            body: expect.stringMatching(/^engram:sealed:v1:1:/),
            tools: [],
          });
        else expect(isSealed(sealed.content)).toBe(true);
        expect(openItem(db, sealed)).toEqual(it);
        // Moved to another id or version, it does not open: never plaintext,
        // never an error (review finding E9.13-1).
        for (const moved of [{ id: id(99) }, { version: 2 }]) {
          const back = openItem(db, { ...sealed, ...moved } as MemoryItem);
          expect(JSON.stringify(back.content)).toContain(UNOPENABLE);
          expect("_sealed" in back).toBe(false);
        }
      }
      expect(contentAad(ALICE, id(1), 1)).toEqual(
        bytes(`engram.content.v1\u0000${ALICE}\u0000${id(1)}\u00001`),
      );
    });
  });

  test("a handle with no key provider reads an unmarked body exactly as stored", () => {
    const { deps } = planeOn(openMem(), shredPolicy());
    const key = ensureDataKey(deps.db, deps.keyProvider as never, ALICE, at(1));
    const sealed = { ...note(1, "x"), content: sealedContent(key, note(1, "x")) } as MemoryItem;
    const bare = openMem();
    // An unmarked body is returned as stored, the same object.
    expect(openItem(bare, sealed)).toBe(sealed);
    const event = { item: sealed, op: "write", reason: "r" } as unknown as MemoryEvent;
    expect(openEvent(bare, event)).toBe(event);
    // A marked one opens to the marker without the provider, never plaintext.
    const marked = { ...sealed, _sealed: true } as unknown as MemoryItem;
    expect(openItem(bare, marked).content).toBe(UNOPENABLE);
  });
});

function openMem(): Db {
  const db = openSqlite(":memory:");
  migrate(db);
  return db;
}

describe("the policy option erasure.mode", () => {
  test("is built: the loader, simulate and the Cedar export accept shred and redact", () => {
    for (const mode of ["shred", "redact"] as const) {
      const policy = { ...testPolicy(), erasure: { mode } } as Policy;
      expect(notBuiltOptions(policy)).toEqual([]);
      const cedar = exportCedar(policy).policies;
      const plain = exportCedar(testPolicy()).policies;
      if (mode === "redact") expect(cedar).toBe(plain);
      else {
        expect(cedar).toContain("Not exported: erasure.mode shred");
        // Only the header line differs: the rules are the same.
        expect(cedar.split("\n").filter((l) => !l.includes("erasure.mode shred"))).toEqual(
          plain.split("\n"),
        );
      }
    }
  });

  test("a shred plane needs a key provider: createPlane refuses one without", () => {
    expect(() =>
      planeOn(openSqlite(":memory:"), shredPolicy(), createFakeAdapter(), false),
    ).toThrow(InvalidCallError);
  });
});

describe("the plane under erasure.mode shred", () => {
  forEachBackend((backend) => {
    test("a person scope's content is sealed in every stored body, and every reader gets the plaintext", async () => {
      const db = backend.open();
      const { plane } = planeOn(db, shredPolicy());
      const w = await plane.write(
        alice,
        note(1, "Alice keeps her passport in the blue folder."),
        at(1),
      );
      expect(w.event.decision).toBe("allow");
      expect(w.event.item?.content).toBe("Alice keeps her passport in the blue folder.");
      const team = await plane.write(
        alice,
        item(2, { scope: "team:core", owner: ALICE, content: "The team meets on Tuesdays." }),
        at(1),
      );
      expect(team.event.decision).toBe("allow");
      const stored = storedText(db);
      expect(stored).not.toContain("blue folder");
      expect(stored).toContain(SEALED_PREFIX);
      // Content outside a person scope is not sealed.
      expect(stored).toContain("The team meets on Tuesdays.");
      expect(dataKeyState(db, ALICE)).toMatchObject({ state: "live", version: 1 });
      expect(dataKeyState(db, "person:rev").state).toBe("none");
      const read = await plane.read(alice, { at: at(2) });
      expect(read.items.map((i) => i.content)).toContain(
        "Alice keeps her passport in the blue folder.",
      );
      expect(allEvents(db).find((e) => e.item_id === id(1))?.item?.content).toBe(
        "Alice keeps her passport in the blue folder.",
      );
      // The projection rebuilt from the log is sealed again, and reads the same.
      const before = currentItems(db);
      const rows = db.prepare("SELECT body FROM items ORDER BY id").all();
      rebuild(db);
      expect(db.prepare("SELECT body FROM items ORDER BY id").all()).toEqual(rows);
      expect(currentItems(db)).toEqual(before);
    });

    test("offboarding shreds the key in the report's transaction and records it; a copy taken before no longer opens", async () => {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(13));
      const { deps, plane } = planeOn(db, shredPolicy());
      await plane.write(alice, note(1, "Alice's door code is 4417."), at(1));
      const copy = JSON.parse(
        String(db.prepare("SELECT body FROM events WHERE item_id = ?").get(id(1))?.body),
      ) as MemoryEvent;
      expect(openEvent(db, copy).item?.content).toBe("Alice's door code is 4417.");
      const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(3));
      expect(report.decision).toBe("allow");
      expect(report.shredded).toEqual({ versions: [1] });
      const last = report.events.at(-1) as MemoryEvent;
      expect(last.policy_id).toBe(OFFBOARD_REPORT_ID);
      expect(last.reason).toContain(`data key version 1 of ${ALICE} shredded`);
      expect(report.not_reached.join("\n")).toContain("operator key");
      expect(report.not_reached.join("\n")).toContain(
        `the store ${deps.adapter.name} is not sealed`,
      );
      expect(dataKeyState(db, ALICE)).toEqual({
        state: "shredded",
        version: 1,
        shredded_at: at(3),
      });
      // The copy (a free page, a backup) opens to the redaction marker only.
      expect(openEvent(db, copy).item?.content).toBe(REDACTED);
      expect(storedText(db)).not.toContain("code is 4417");
      // The chain verifies across a shredded offboarding as across a redacting one.
      const chain = verifyChain(db);
      expect(chain.first_break).toBeNull();
      expect(chain.counts.erased).toBeGreaterThan(0);
    });

    test("a write into a shredded scope is refused with a reason, under shred only", async () => {
      const db = backend.open();
      const { deps, plane } = planeOn(db, shredPolicy());
      await plane.write(alice, note(1, "first"), at(1));
      await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
      const again = await plane.write(alice, note(2, "after the offboarding"), at(3));
      expect(again.event.decision).toBe("deny");
      expect(again.event.policy_id).toBe(SHREDDED_SCOPE_ID);
      expect(again.event.reason).toContain("shredded");
      expect(storedText(db)).not.toContain("after the offboarding");
    });

    test("a promotion out of the person scope writes plaintext into the target; the history in the person scope stays sealed", async () => {
      const db = backend.open();
      const policy = shredPolicy();
      const { plane } = planeOn(db, policy);
      await plane.write(alice, note(1, "Deploys freeze on Fridays."), at(1));
      const p = await plane.promote(reviewer, id(1), "team:core", at(2), { review: true });
      expect(p.event.decision).toBe("allow");
      const target = p.event.item_id as string;
      const row = db.prepare("SELECT body FROM items WHERE id = ?").get(target);
      expect(JSON.parse(String(row?.body)).scope).toBe("team:core");
      expect(String(row?.body)).toContain("Deploys freeze on Fridays.");
      // The person-scope version and its history stay sealed.
      const source = db.prepare("SELECT body FROM items WHERE id = ?").get(id(1));
      expect(String(source?.body)).not.toContain("Deploys freeze");
      const first = db
        .prepare("SELECT body FROM events WHERE item_id = ? AND op = 'write'")
        .get(id(1));
      expect(String(first?.body)).not.toContain("Deploys freeze");
    });

    test("the evidence of a lint about a person scope is sealed in the log and opened for readers", async () => {
      const db = backend.open();
      const policy = shredPolicy({ lints: { enabled: ["duplicate"], thresholds: {} } });
      const { plane } = planeOn(db, policy);
      await plane.write(alice, note(1, "Alice runs on Sundays."), at(1));
      await plane.write(alice, note(2, "Alice runs on Sundays."), at(1));
      const lint = await plane.lint(alice, at(2), ALICE);
      expect(lint.findings.length).toBeGreaterThan(0);
      const stored = db.prepare("SELECT body FROM events WHERE op = 'lint'").all();
      const reasons = stored.map((r) => (JSON.parse(String(r.body)) as MemoryEvent).reason);
      expect(reasons.some((r) => r.includes(SEALED_PREFIX))).toBe(true);
      const opened = allEvents(db).filter((e) => e.op === "lint");
      expect(opened.some((e) => e.reason.includes(SEALED_PREFIX))).toBe(false);
      expect(opened.map((e) => e.reason)).toEqual(
        lint.events.filter((e) => e.op === "lint").map((e) => e.reason),
      );
    });
  });

  test("a store failure keeps the key: the items not erased stay readable, and a rerun shreds it", async () => {
    const db = openSqlite(":memory:");
    const fake = createFakeAdapter();
    let failing = true;
    const flaky: Adapter = {
      ...fake,
      write: (i) => fake.write(i),
      read: (r) => fake.read(r),
      list: (s) => fake.list(s),
      delete: async (r) => {
        if (failing) throw new Error("the store is down");
        return fake.delete(r);
      },
      deleteIf: async (r, expected) => {
        if (failing) throw new Error("the store is down");
        return (fake.deleteIf as NonNullable<Adapter["deleteIf"]>)(r, expected);
      },
    };
    const { deps, plane } = planeOn(db, shredPolicy(), flaky);
    await plane.write(alice, note(1, "kept back"), at(1));
    const first = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(first.erased.store_failures.length).toBe(1);
    expect(first.shredded).toBeUndefined();
    expect(first.not_reached.join("\n")).toContain("data key");
    expect(dataKeyState(db, ALICE).state).toBe("live");
    expect(currentItems(db).find((i) => i.id === id(1))?.content).toBe("kept back");
    failing = false;
    const second = await offboard(deps, alice, { person: ALICE, roles: [] }, at(3));
    expect(second.shredded).toEqual({ versions: [1] });
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
  });

  test("an offboarding of a scope that never held a key leaves a tombstone, so it is not re-keyed", async () => {
    const db = openSqlite(":memory:");
    const { deps, plane } = planeOn(db, shredPolicy());
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toEqual({ versions: [1] });
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
    const w = await plane.write(alice, note(1, "x"), at(3));
    expect(w.event.policy_id).toBe(SHREDDED_SCOPE_ID);
  });

  test("redaction stays the default: absent and redact store plaintext, make no key, and decide as before", async () => {
    const run = async (policy: Policy, withKeys: boolean) => {
      const db = openSqlite(":memory:");
      const { deps, plane } = planeOn(db, policy, createFakeAdapter(), withKeys);
      await plane.write(alice, note(1, "plain as ever"), at(1));
      const written = storedText(db);
      const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
      const after = await plane.write(alice, note(2, "written after"), at(3));
      return {
        events: db.prepare("SELECT body FROM events ORDER BY seq").all(),
        keys: db.prepare("SELECT count(*) AS n FROM data_keys").get()?.n,
        report,
        written,
        after: after.event.decision,
      };
    };
    const absent = await run(testPolicy(), false);
    expect(absent.keys).toBe(0);
    expect(absent.report.shredded).toBeUndefined();
    expect(absent.after).toBe("allow");
    expect(absent.written).toContain("plain as ever");
    const redact = await run({ ...testPolicy(), erasure: { mode: "redact" } } as Policy, true);
    expect(redact.keys).toBe(0);
    // A provider on a redacting plane changes no byte.
    expect(redact.events).toEqual(absent.events);
    expect(redact.report).toEqual(absent.report);
  });
});

const KNOWN = "01194d81ebd8ca32919ab693ff28bc4e9e87a5a9cca081543558d5d1fa8b113796a230";
