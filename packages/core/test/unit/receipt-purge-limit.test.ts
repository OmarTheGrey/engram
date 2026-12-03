// Card CDEL: an erasure receipt states, per store, when adoption's purge of a
// record the erasure left there is not one step (ADR XXXX): a store whose
// conditional delete compares and then deletes (best effort, as Mem0's), or
// one with no conditional delete (a re-read, then a delete), gets a target
// field and a limit naming the window; a store whose conditional delete is
// atomic gets neither, so every receipt issued before card CDEL, and its
// recomputation, stays as it was.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Adapter } from "../../src/adapter.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { type ReceiptTarget, receiptLimits, receiptTargets } from "../../src/receipt.ts";

const db = () => {
  const d = openSqlite(":memory:");
  migrate(d);
  return d;
};
const storeOf = (targets: ReceiptTarget[]) =>
  targets.find((t) => t.kind === "store") as Extract<ReceiptTarget, { kind: "store" }>;
const purgeLimits = (targets: ReceiptTarget[]) =>
  receiptLimits(targets, "redact", null).filter((l) => l.what.includes("(card CDEL)"));

describe("card CDEL: the receipt names a store's purge window", () => {
  test("a store whose conditional delete is atomic: no field, no limit, as before", () => {
    const targets = receiptTargets(db(), createFakeAdapter());
    expect(storeOf(targets)).not.toHaveProperty("conditional_delete");
    expect(purgeLimits(targets)).toEqual([]);
  });

  test("a store with a best-effort conditional delete: stated, and its window named", () => {
    const fake = createFakeAdapter();
    const bestEffort: Adapter = {
      ...fake,
      capabilities: { ...fake.capabilities, atomic_conditional_delete: false },
    };
    const targets = receiptTargets(db(), bestEffort);
    expect(storeOf(targets).conditional_delete).toBe("best-effort");
    const [limit] = purgeLimits(targets);
    expect(limit?.target).toBe("fake");
    expect(limit?.what).toMatch(/compares and then deletes in two calls/);
  });

  test("a store with no conditional delete: stated, and the re-read's window named", () => {
    const targets = receiptTargets(db(), createFakeAdapter({ deleteIf: false }));
    expect(storeOf(targets).conditional_delete).toBe("none");
    expect(purgeLimits(targets)[0]?.what).toMatch(/reads it again and then deletes it/);
  });

  test("a receipt's targets from before card CDEL, which have no such field, recompute no purge limit", () => {
    const [log] = receiptTargets(db(), createFakeAdapter()) as [ReceiptTarget];
    const before: ReceiptTarget[] = [
      log,
      { kind: "store", name: "mem0", sealed: false, native_history: false, identity: null },
    ];
    expect(purgeLimits(before)).toEqual([]);
  });
});
