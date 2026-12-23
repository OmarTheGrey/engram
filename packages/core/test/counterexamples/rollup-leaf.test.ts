// Card GV18's third review: a rolled-up read's stub kept, in its reason, the
// leaf its chain entry hashes, and the reader was shown that reason as it
// stands. The leaf is the hash of the read's original body, out-of-reach
// count included (card RD2 never shows a reader that count: how many projected
// items lie outside the reader's reach), and for a read
// made in process nothing in it is salted. So the reader, who had been shown
// everything of its own read but that count, rebuilt the reason for k = 0, 1,
// 2 and so on, hashed each, and matched the leaf: how many items others hold
// beyond its reach. The stub as a reader is shown it names no leaf, and
// since the fourth review no rollup number either (read-reason.ts
// shownReadReason, chain.ts shownStubReason); the verifier still reads the
// stored stub.
//
// Counterexample style: lee holds k private items beyond dana's reach;
// dana reads, the operator rolls the read up, and dana looks at her timeline.
import { describe, expect, test } from "vitest";
import { createFakeAdapter } from "../../../adapters/src/index.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { allEvents, currentItems } from "../../src/events.ts";
import { keepChain, shownStubReason, skeletonHash, stubMark } from "../../src/log/chain.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { OUT_OF_REACH_WITHHELD, shownReadReason } from "../../src/plane/read-reason.ts";
import { type Actor, accessTime, createPlane } from "../../src/plane.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { visibleEvents } from "../../src/visible.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const lee: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee"],
  source: "user",
};

const SHOWN_STUB =
  "rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq";
const HEX64 = /[0-9a-f]{64}/;
const HEX64_ALL = /[0-9a-f]{64}/g;

function provenance(actor: string): MemoryItem["provenance"] {
  return { kind: "user", ref: "d", hash: `sha256:${"0".repeat(64)}`, actor };
}

/**
 * A chained log where lee makes seven writes, `held` of them into her own
 * scope and the rest into one she is no member of (denied, so nothing is
 * held), dana writes one item and reads "alpha", and the operator rolls the
 * read up. The logs of any two `held` agree on all dana may read.
 */
async function rolledLog(held: number) {
  const db: Db = openSqlite(":memory:");
  migrate(db);
  keepChain(db, seededKeeper(1));
  let n = 0;
  const policy = testPolicy();
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900000 + ++n),
  });
  for (let i = 1; i <= 7; i++) {
    const scope = i <= held ? "person:lee" : "person:zed";
    const w = await plane.write(
      lee,
      item(i, {
        scope,
        owner: lee.id,
        content: `alpha secret ${i}`,
        provenance: provenance(lee.id),
      }),
      AT,
    );
    expect(w.event.decision, w.event.reason).toBe(i <= held ? "allow" : "deny");
  }
  await plane.write(
    dana,
    item(50, {
      scope: "person:dana",
      owner: dana.id,
      content: "alpha mine",
      provenance: provenance(dana.id),
    }),
    AT,
  );
  const read = await plane.read(dana, { text: "alpha", at: AT });
  const stored = allEvents(db).find((e) => e.id === read.event.id) as MemoryEvent;
  const cut = rollupReads(db, {
    at: AT,
    signer: fixedSigner(),
    verify: ed25519Check,
    write: () => undefined,
  });
  expect(cut.n).toBe(1);
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const view = { policy, at: accessTime(db, AT), current: (i: string) => items.get(i) };
  const seen = visibleEvents(dana, allEvents(db), view);
  const stub = allEvents(db).find((e) => e.id === read.event.id) as MemoryEvent;
  db.close();
  return { stored, stub, seen, readId: read.event.id };
}

describe("a rolled-up read shows its reader no chain leaf (GV18's third review)", () => {
  for (const k of [0, 3, 7])
    test(`with ${k} of lee's items held, dana's timeline names the rollup and her read's event carries no digest`, async () => {
      const { stub, seen, readId } = await rolledLog(k);
      // The log keeps the leaf, which the verifier reads.
      expect(stubMark(stub)?.rollup).toBe(1);
      expect(stubMark(stub)?.leaf).toMatch(/^[0-9a-f]{64}$/);
      const mine = seen.find((e) => e.id === readId);
      expect(mine?.reason).toBe(SHOWN_STUB);
      // The read's event as dana is shown it carries no digest at all.
      expect(JSON.stringify(mine)).not.toMatch(HEX64);
      expect(JSON.stringify(seen)).not.toContain(stubMark(stub)?.leaf);
    });

  test("the reviewer's brute force no longer recovers the out-of-reach count", async () => {
    const { stored, stub, seen, readId } = await rolledLog(3);
    // What dana was shown of her read before the rollup: all but the count.
    const before = shownReadReason(stored.reason);
    expect(before).toContain(OUT_OF_REACH_WITHHELD);
    // The probe's attack, against every 64-hex digest dana is shown after it.
    const shown = new Set(JSON.stringify(seen).match(HEX64_ALL) ?? []);
    const recovered: number[] = [];
    for (let k = 0; k <= 200; k++) {
      const guess = before.replace(
        OUT_OF_REACH_WITHHELD,
        `${k} projected ${k === 1 ? "item" : "items"} outside the reader's reach were not candidates`,
      );
      if (shown.has(skeletonHash({ ...stub, reason: guess }, {}))) recovered.push(k);
    }
    expect(recovered).toEqual([]);
    // The attack's premise holds on the stored stub: the leaf is that hash at k = 3.
    const leaf = stubMark(stub)?.leaf;
    const at3 = before.replace(
      OUT_OF_REACH_WITHHELD,
      "3 projected items outside the reader's reach were not candidates",
    );
    expect(skeletonHash({ ...stub, reason: at3 }, {})).toBe(leaf);
    // Before this fix dana was shown that leaf, and the search above found 3.
    expect(seen.find((e) => e.id === readId)?.reason).toBe(SHOWN_STUB);
  });

  test("two logs that agree on all dana may read show her the same timeline after a rollup", async () => {
    const three = await rolledLog(3);
    const seven = await rolledLog(7);
    // The logs differ in what they keep: the stub's leaf commits to the count.
    expect(stubMark(three.stub)?.leaf).not.toBe(stubMark(seven.stub)?.leaf);
    expect(JSON.stringify(seven.seen)).toBe(JSON.stringify(three.seen));
  });

  test("shownStubReason maps a stub's reason to one fixed line and leaves any other text", () => {
    const leaf = "a".repeat(64);
    const stored = `rolled up into rollup 12; its reason and explanations are in the rollup file, leaf ${leaf}`;
    // Neither the leaf nor the number (the fourth review: the number counts
    // earlier rollups, which another actor's read alone can make).
    expect(shownStubReason(stored)).toBe(SHOWN_STUB);
    expect(shownStubReason(stored.replace("rollup 12", "rollup 1"))).toBe(SHOWN_STUB);
    expect(shownReadReason(stored)).toBe(shownStubReason(stored));
    expect(shownStubReason("returned 0 of 0 candidates")).toBeNull();
    // A reader's form is a fixed point.
    expect(shownReadReason(shownReadReason(stored))).toBe(shownReadReason(stored));
  });
});
