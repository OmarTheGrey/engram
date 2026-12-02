// The erasure-residue check (card X19, proposal U7) on its first two persons,
// on SQLite: person 1 holds the record a read-only store keeps, person 2 the
// record that moved. The full run (20 persons, both backends, four stores) is
// research/scripts/h3_erasure_residue.py's, through `make test-repro`.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanBytes } from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { drawCanaries } from "../../src/residue/canaries.ts";
import {
  type CanaryRow,
  type CheckOutcome,
  keyNeedles,
  runResidueCheck,
  type StoreName,
} from "../../src/residue/check.ts";

const CASSETTES = fileURLToPath(
  new URL("../../../../fixtures/cassettes/x19-erasure-residue", import.meta.url),
);
const SEED = 20261128;

// Mem0 keeps its SQLite files open until the process ends, and Windows will
// not remove an open file, so its runs are made in folders removed here, as
// far as they can be (research/scripts/h3_erasure_residue.py removes its own
// after node exits).
const works: string[] = [];
const work = (store: StoreName) => {
  if (store !== "mem0") return {};
  const dir = mkdtempSync(join(tmpdir(), "engram-x19-test-"));
  works.push(dir);
  return { work: dir };
};
afterAll(() => {
  for (const dir of works)
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
});

const runs = new Map<StoreName, Promise<CheckOutcome>>();
const run = (store: StoreName) => {
  if (!runs.has(store))
    runs.set(
      store,
      runResidueCheck({
        backend: "sqlite",
        store,
        seed: SEED,
        cassettes: CASSETTES,
        persons: 2,
        ...work(store),
      }),
    );
  return runs.get(store) as Promise<CheckOutcome>;
};

const exposed = (o: CheckOutcome) => o.canaries.filter((c) => c.role !== "never");
const residueIn = (c: CanaryRow, tier: keyof CanaryRow["text"]) =>
  c.text[tier] === "residue" || c.hash[tier] === "residue";

describe("the canaries", () => {
  test("are drawn from the seed alone, distinct, and none holds another", () => {
    const a = drawCanaries(SEED, 400);
    expect(drawCanaries(SEED, 400)).toEqual(a);
    expect(new Set(a).size).toBe(400);
    expect(drawCanaries(SEED + 1, 400)).not.toEqual(a);
    for (const c of a) {
      expect(c).toMatch(/^canary-[a-z]+-[a-z]+-\d{4}$/);
      expect(a.filter((d) => d !== c && d.includes(c))).toEqual([]);
    }
  });
});

describe.each(["mcp-memory", "files"] as const)("the check on SQLite and %s", (store) => {
  test("finds every exposed canary in the projection, the events and the store before the offboarding", async () => {
    const o = await run(store);
    expect(exposed(o)).toHaveLength(20);
    for (const c of exposed(o)) expect(c.before).toEqual(["projection", "events", "store-records"]);
    expect(o.summary_calls).toEqual({ hits: 2, recorded: 0 });
  }, 120_000);

  test("after it and an adoption, the log tiers hold no erased canary, and the store keeps only the record whose store refuses the delete", async () => {
    const o = await run(store);
    expect(o.reports).toMatchObject({ left_in_store: 1, not_found_in_store: 1, store_failures: 0 });
    for (const c of exposed(o))
      for (const tier of ["projection", "explanations", "events", "log-other"] as const)
        expect(residueIn(c, tier), `${c.person}/${c.slot} in ${tier}`).toBe(false);
    // Card ERASE-RES: the adoption deletes the record the erasure found
    // nowhere (person 2's), and keeps the one its store will not delete and
    // the two at a ref a team item holds.
    expect(o.adoptions).toEqual({ listed: 4, denied: 4, records_left: 3 });
    const stored = exposed(o).filter((c) => residueIn(c, "store-records"));
    expect(stored.map((c) => [c.person, c.slot, c.role])).toEqual([[1, 5, "left-in-store"]]);
    // Both erased versions' content hashes stay in the erase events by decision.
    for (const c of exposed(o).filter((c) => c.slot === 5 && c.person <= 2))
      expect(c.hash.events).toBe("erased-content-hash");
  }, 120_000);

  test("as the offboardings leave them, before the adoption, the store holds both records card E1.7 names (review ERASE-RES-3)", async () => {
    const o = await run(store);
    for (const c of o.canaries) expect(c.offboarded, `${c.person}/${c.slot}`).toBeDefined();
    const residueAt = (c: CanaryRow, tier: keyof CanaryRow["text"]) =>
      c.offboarded?.text[tier] === "residue" || c.offboarded?.hash[tier] === "residue";
    const stored = exposed(o).filter((c) => residueAt(c, "store-records"));
    expect(stored.map((c) => [c.person, c.slot, c.role])).toEqual([
      [1, 5, "left-in-store"],
      [2, 5, "not-found"],
    ]);
    for (const c of exposed(o))
      for (const tier of ["projection", "explanations", "events", "log-other"] as const)
        expect(residueAt(c, tier), `${c.person}/${c.slot} in ${tier}`).toBe(false);
  }, 120_000);

  test("counts the promoted and the shared-ref facts as retained by decision, never as residue, and finds no never-exposed canary", async () => {
    const o = await run(store);
    for (const c of exposed(o).filter((c) => c.slot === 3)) {
      expect(c.text.projection).toBe("promoted");
      expect(c.text["store-records"]).toBe("promoted");
    }
    for (const c of exposed(o).filter((c) => c.slot === 4)) {
      expect(c.text["store-records"]).toBe("shared-store-ref");
      expect(c.text.projection).toBe("shared-store-ref");
      expect(Object.values(c.text)).not.toContain("residue");
    }
    // In the bytes a kept canary is indeterminate, never retained and never residue.
    for (const c of exposed(o).filter((c) => c.slot === 3 || c.slot === 4))
      for (const tier of ["db-file", "db-wal", "store-files"] as const) {
        expect([undefined, "indeterminate"]).toContain(c.text[tier]);
        expect([undefined, "indeterminate"]).toContain(c.hash[tier]);
      }
    for (const c of o.canaries.filter((c) => c.role === "never")) {
      expect(c.text).toEqual({});
      expect(c.hash).toEqual({});
    }
    expect(o.byte_tiers).toEqual({
      "db-file": true,
      "db-wal": true,
      "store-files": true,
      "store-history": false,
    });
  }, 120_000);
});

describe("the check's bytes", () => {
  test("are the same on a second run", async () => {
    const again = await runResidueCheck({
      backend: "sqlite",
      store: "mcp-memory",
      seed: SEED,
      cassettes: CASSETTES,
      persons: 2,
    });
    expect(JSON.stringify(again)).toBe(JSON.stringify(await run("mcp-memory")));
  }, 120_000);
});

// Card E9.13: the same check under erasure.mode shred (ADR 0051), on its
// first two persons, on SQLite and the files store, which its wrapper seals.
describe("the check under shred, on SQLite and files", () => {
  let shredded: Promise<CheckOutcome> | undefined;
  const runShred = () => {
    shredded ??= runResidueCheck({
      backend: "sqlite",
      store: "files",
      seed: SEED,
      cassettes: CASSETTES,
      persons: 2,
      erasure: "shred",
    });
    return shredded;
  };

  test("before the offboarding, the log holds a person's canary in plaintext only where it left the person scope", async () => {
    const o = await runShred();
    expect(o.erasure).toBe("shred");
    for (const c of exposed(o))
      expect(c.before, `${c.person}/${c.slot}`).toEqual(
        // Slot 3 is promoted into the team and slot 4 shared into it, both in
        // plaintext, as everything outside a person scope is; the rest is
        // sealed in the log and opened only through the store's wrapper.
        c.slot === 3 || c.slot === 4
          ? ["projection", "events", "store-records"]
          : ["store-records"],
      );
  }, 120_000);

  test("after it, no exposed canary's text is residue anywhere, the two left records included, and both keys are shredded", async () => {
    const o = await runShred();
    expect(o.reports).toMatchObject({ left_in_store: 1, not_found_in_store: 1, store_failures: 0 });
    for (const c of exposed(o))
      for (const [tier, outcome] of Object.entries(c.text))
        expect(outcome, `${c.person}/${c.slot} in ${tier}`).not.toBe("residue");
    expect(o.keys?.shredded).toBe(2);
    expect(o.keys?.persons).toBe(2);
    // secure_delete and the truncated WAL (review finding E9.13-3).
    expect(o.keys?.wrapped_in_bytes).toEqual({ "db-file": 0, "db-wal": 0 });
  }, 120_000);

  test("the left record and the moved one, sealed under a shredded key: the adoption deletes the moved one and cannot delete the other", async () => {
    const o = await runShred();
    expect(o.adoptions).toEqual({ listed: 4, denied: 4, records_left: 3 });
  }, 120_000);

  test("the redaction's outcome carries no shred fields", async () => {
    const o = await run("files");
    expect("erasure" in o).toBe(false);
    expect("keys" in o).toBe(false);
  }, 120_000);
});

// Card ERASE-RES: under shred Mem0 and Letta are sealed by their wrappers,
// so after the offboarding no exposed canary's text is found in Mem0's own
// files or in any object of Letta's git history; under redaction both still
// hold them.
describe.each(["mem0", "letta"] as const)("the check on SQLite and %s", (store) => {
  const tier = store === "letta" ? "store-history" : "store-files";
  let shredded: Promise<CheckOutcome> | undefined;
  const runShred = () => {
    shredded ??= runResidueCheck({
      backend: "sqlite",
      store,
      seed: SEED,
      cassettes: CASSETTES,
      persons: 2,
      erasure: "shred",
      ...work(store),
    });
    return shredded;
  };

  test(`under shred, no exposed canary's text is residue in ${tier} or anywhere else`, async () => {
    const o = await runShred();
    expect(o.byte_tiers[tier]).toBe(true);
    for (const c of exposed(o))
      for (const [t, outcome] of Object.entries(c.text))
        expect(outcome, `${c.person}/${c.slot} in ${t}`).not.toBe("residue");
    expect(o.adoptions).toEqual({ listed: 4, denied: 4, records_left: 3 });
  }, 240_000);

  test(`under redaction, ${tier} still holds the erased canaries' text`, async () => {
    const o = await run(store);
    const held = exposed(o).filter((c) => c.text[tier] === "residue");
    expect(held.length).toBeGreaterThan(0);
  }, 240_000);
});

// Verification V-4: a wrapped key split by a WAL page header is still found.
describe("the wrapped-key search", () => {
  test("finds a key a 24-byte page header splits once, which a whole-key search misses", () => {
    const hex = "0123456789abcdef".repeat(8).slice(0, 120);
    for (const at of [1, 30, 59, 60, 61, 90, 119]) {
      const bytes = new TextEncoder().encode(
        `${hex.slice(0, at)}${"\u0000".repeat(24)}${hex.slice(at)}`,
      );
      expect(new Set(scanBytes(bytes, keyNeedles("person:p01", hex))).size, `split at ${at}`).toBe(
        1,
      );
      expect(scanBytes(bytes, [{ key: "person:p01", text: hex }])).toEqual([]);
    }
  });
});
