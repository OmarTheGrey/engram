// Card GV59d1: two principals a database cannot tell apart. A lone surrogate
// in a parameter is written as U+FFFD, by either driver's encoding and by the
// lists plane/hits.ts makes, so `person:a\ud83d` and `person:a\ufffd` are one
// value in SQL. They are two in JavaScript, which judges last: what one is
// granted, owns, or may see for owning it above its clearance, is never given
// to the other. Asked in both directions, through the guard, a read and a read
// by id, on each backend, with the ids a returned item's lineage names.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const actor = (who: string, more: string[] = []): Actor => ({
  id: who,
  level: "person",
  memberships: [who, ...more],
  source: "user",
});
const LONE = "person:a\ud83d";
const MARK = "person:a\ufffd";
const WRITER = actor("person:w", ["team:x", "team:far"]);
const POLICY: Policy = testPolicy({
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [{ reader: "person", reach: { general: "private", pay: "normal" } }],
  },
});

forEachBackend((backend) => {
  describe(`two principals that are one in SQL, on ${backend.name}`, () => {
    for (const [name, holder, other] of [
      ["the lone surrogate's, asked by U+FFFD", LONE, MARK],
      ["U+FFFD's, asked by the lone surrogate", MARK, LONE],
    ] as const)
      for (const shred of [false, true])
        test(`${name}${shred ? ", sealed" : ""}: nothing is given to the other`, async () => {
          const db = backend.open();
          migrate(db);
          let n = 0;
          const plane = createPlane({
            db,
            adapter: createFakeAdapter({ search: false }),
            policy: shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY,
            newId: () => id(900_000 + ++n),
            retrieval: { pipeline: "index" },
            ...(shred ? { keyProvider: fakeKeyProvider({ seed: "one-in-sql" }) } : {}),
          });
          const owner = actor(holder, ["team:x"]);
          const put = async (by: Actor, k: number, over: Record<string, unknown>) => {
            const { event } = await plane.write(
              by,
              item(k, { owner: by.id, content: "amber", ...over } as Partial<MemoryItem>),
              AT,
            );
            expect(event.decision, event.reason).toBe("allow");
          };
          // Granted to the holder, in a scope neither is a member of.
          await put(WRITER, 1, {
            scope: "team:far",
            grants: [
              { to: holder, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
            ],
          });
          // The holder's own, above the clearance either has of another's.
          const label = { sensitivity: "sensitive", category: "pay", schema_version: 2 };
          await put(owner, 2, { scope: "team:x", ...label });
          // One both may read, whose lineage names the two.
          await put(WRITER, 3, { scope: "team:x", lineage: [id(1), id(2)] });

          const seen = async (who: string) => {
            const asker = actor(who, ["team:x"]);
            const of = async (call: Promise<{ items: readonly MemoryItem[] }>) => {
              const { items } = await call;
              return {
                ids: items.map((i) => i.id).sort(),
                lineage: items.find((i) => i.id === id(3))?.lineage,
              };
            };
            // A plain read by an id that holds a lone surrogate may fail on
            // Postgres (card GV72): it is the caller's own, and gives nothing.
            const own = <T>(call: Promise<T>) =>
              call.catch((e: Error) => {
                expect(e.message).toMatch(/invalid input syntax for type json/);
                expect([backend.name, who]).toEqual(["postgres", LONE]);
                return undefined;
              });
            const reads = [
              await own(of(plane.read(asker, { text: "amber", at: AT }))),
              await own(of(plane.read(asker, { at: AT }))),
            ];
            for (const k of [1, 2, 3])
              reads.push(await own(of(plane.readById(asker, id(k), { at: AT }))));
            return {
              guard: await of(plane.guard(asker, { question: "amber", k: 10, at: AT })),
              reads: reads.filter((r) => r !== undefined),
            };
          };
          const theirs = await seen(holder);
          expect(theirs.guard.ids).toEqual([id(1), id(2), id(3)]);
          const others = await seen(other);
          expect(others.guard).toEqual({ ids: [id(3)], lineage: [] });
          for (const r of others.reads) {
            expect(r.ids).not.toContain(id(1));
            expect(r.ids).not.toContain(id(2));
            expect(r.lineage ?? []).toEqual([]);
          }
        });

    // Postgres holds no text with U+0000, so it refuses a parameter with it
    // (card GV72). That is the asker's own id or membership, its own call and
    // no other's, and it is given nothing.
    test("an asker whose own id or membership holds U+0000 fails its own guard alone", async () => {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter({ search: false }),
        policy: POLICY,
        newId: () => id(900_000 + ++n),
        retrieval: { pipeline: "index" },
      });
      await plane.write(
        WRITER,
        item(1, { owner: WRITER.id, scope: "team:x", content: "amber" } as Partial<MemoryItem>),
        AT,
      );
      const ask = { question: "amber", at: AT };
      const sound = actor("person:s", ["team:x"]);
      const given = async (asker: Actor) => (await plane.guard(asker, ask)).items.map((i) => i.id);
      for (const odd of [actor("person:s\u0000"), actor("person:s", ["team:y\u0000"])]) {
        const before = plane.events().length;
        const got = await given(odd).catch((e: Error) => e.message);
        if (typeof got === "string") {
          expect([backend.name, got]).toEqual([
            "postgres",
            expect.stringMatching(/unsupported Unicode escape sequence|invalid byte sequence/),
          ]);
          expect(plane.events().length).toBe(before);
        } else expect(got).toEqual([]);
        expect(await given(sound)).toEqual([id(1)]);
      }
    });

    test("no item lies in a scope that holds either, so none is a member's by it", async () => {
      let made = 0;
      const db = backend.open();
      migrate(db);
      const plane = createPlane({
        db,
        adapter: createFakeAdapter({ search: false }),
        policy: POLICY,
        newId: () => id(900_000 + ++made),
        retrieval: { pipeline: "index" },
      });
      let n = 0;
      for (const scope of [LONE, MARK, "team:x\ud83d", "team:x\ufffd", "team:x\u0000"]) {
        const it = item(++n, { owner: "person:w", scope } as Partial<MemoryItem>);
        const { event } = await plane.write(actor("person:w", [scope]), it, AT);
        expect([event.decision, event.policy_id]).toEqual(["deny", "engram/write/schema"]);
      }
    });
  });
});
