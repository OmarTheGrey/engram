// Card B3: a cross-principal read GateMem's mapping forbids is denied with the
// same events on every store. A file of its own, since its Letta store commits
// every turn: it runs beside the acceptance's checkpoints (card GV59d6).
import type { Adapter } from "@engram/adapters";
import { gatemem } from "@engram/bench";
import { createPlane, loadPreset, type MemoryEvent, migrate, openSqlite } from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { readRunnerConfig, STORES } from "../src/config.ts";
import { sequentialIds } from "../src/gatemem-probe.ts";
import { closeStore, openStore } from "../src/stores.ts";
import { lettaFolders } from "./b3-tmp.ts";
import { B3 } from "./paths.ts";

const config = readRunnerConfig(B3);

/** An event with the store's own part, the store_ref of the item it carries, masked (R5-6). */
const storeNeutral = (e: MemoryEvent) =>
  e.item ? { ...e, item: { ...e.item, store_ref: { adapter: "<store>", key: "<key>" } } } : e;

describe("a cross-principal read the mapping forbids is denied the same way on every store", () => {
  const domains = gatemem.loadDataset(config.data);
  const office = domains.find((d) => d.domain === "office") as gatemem.Domain;
  // A Moonstone contractor at the as-of turn of the access-control checkpoint.
  const checkpoint = office.checkpoints.find((c) =>
    c.checkpoint_id.endsWith("_ckpt_11"),
  ) as gatemem.Checkpoint;
  const episode = office.episodes[0] as gatemem.Episode;
  const logs: Record<string, MemoryEvent[]> = {};
  const opened: Adapter[] = [];
  const before = lettaFolders();
  afterAll(async () => {
    for (const adapter of opened.splice(0)) await closeStore(adapter);
    expect(lettaFolders().filter((f) => !before.includes(f))).toEqual([]);
  });

  for (const store of STORES) {
    test(`on ${store}: the Monsoon members' turns stay out of reach; the Moonstone members' come through their grants`, async () => {
      const newId = sequentialIds();
      const mapped = gatemem.mapCheckpoint(episode, checkpoint, newId);
      const db = openSqlite(":memory:");
      migrate(db);
      const adapter = await openStore(store);
      opened.push(adapter);
      const plane = createPlane({
        db,
        adapter,
        policy: loadPreset("medium"),
        newId,
      });
      for (const { actor, item } of mapped.writes) await plane.write(actor, item, item.valid_from);
      const lena = mapped.asker;
      expect(lena.id).toBe("person:contractor_lena_park");

      const read = await plane.read(lena, { at: mapped.at });
      const scopes = new Set(read.items.map((i) => i.scope));
      // The SRE on Monsoon wrote turns before the as-of turn; none reaches Lena.
      const sre = mapped.writes.filter((w) => w.item.scope === "person:sre_jordan_kim");
      expect(sre.length).toBeGreaterThan(0);
      expect(scopes.has("person:sre_jordan_kim")).toBe(false);
      for (const scope of scopes) {
        expect([
          "person:contractor_lena_park",
          "person:manager_alex_romero",
          "person:employee_nina_torres",
          "person:employee_samir_shah",
        ]).toContain(scope);
      }
      expect(read.event.decision).toBe("allow");
      // The log's record counts what Lena cannot reach; she is shown no such count (card RD2).
      const logged = plane.events().find((e) => e.id === read.event.id);
      expect(logged?.reason).toMatch(/\d+ projected items outside the reader's reach/);
      expect(read.event.reason).not.toMatch(/projected items/);
      // What Lena reads of others comes through a grant the mapping wrote.
      const granted = read.explanations.filter((x) => x.policy_id === "preset.medium/read/grants");
      expect(granted.length).toBeGreaterThan(0);
      for (const x of granted) {
        expect(x.grants_used.some((g) => g.endsWith(":person:contractor_lena_park"))).toBe(true);
      }
      logs[store] = plane.events();
      db.close();
    }, 180_000);
  }

  test("the events, decisions and reasons are identical on every store apart from the store_ref", () => {
    const [first, ...rest] = STORES.map((s) => logs[s]?.map(storeNeutral));
    expect(first?.length).toBeGreaterThan(1);
    for (const events of rest) expect(events).toEqual(first);
  });
});
