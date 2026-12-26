// Card GV7 (card GV52's row 34, gv5-finding-explanation-words, second
// point): why not this item, for a guard. Plane.explainAbsent with `guard`
// explains the guard with the same question, not the plain read: on a plane
// built with the text index its stated word match (so a word inside a longer
// word is no match, where the read's substring match would take it), the
// fetch's cut at the plane's limit, the read filter, and the guard's cap. It
// runs the guard's own decision under the lock and records nothing, so its
// answer is the guard's by construction; on SQLite and embedded Postgres.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { ABSENT_RANK_CUT_ID } from "../../../src/plane/explain-absent.ts";
import { GUARD_CAP_ID, GUARD_FETCH_LIMIT_ID } from "../../../src/plane/guard.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const READER: Actor = {
  id: "person:r",
  level: "person",
  memberships: ["person:r", "team:a"],
  source: "user",
};
const WRITER: Actor = { ...READER, id: "person:w", memberships: ["person:w", "team:a"] };

forEachBackend((backend: Backend) => {
  describe(`card GV7: why not this item, for a guard, on ${backend.name}`, () => {
    test("each stage of the guard: its word match, the fetch's cut, the filter, the cap; and nothing recorded", async () => {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy(),
        newId: () => id(900_000 + ++n),
        retrieval: { pipeline: "index", fetch: 3 },
      });
      const writes: MemoryItem[] = [
        item(1, { scope: "team:a", owner: WRITER.id, content: "budget plan review" }),
        item(2, { scope: "team:a", owner: WRITER.id, content: "budget plan" }),
        item(3, { scope: "team:a", owner: WRITER.id, content: "budget notes" }),
        item(4, {
          scope: "team:a",
          owner: WRITER.id,
          content: "budget memo",
          valid_from: "2026-09-01T00:00:00Z",
        }),
        // A word inside a longer word: the read's substring match takes it, the guard's does not.
        item(5, { scope: "team:a", owner: WRITER.id, content: "budgets overview" }),
        item(6, {
          scope: "team:a",
          owner: WRITER.id,
          content: "budget retired",
          status: "retired",
        }),
      ];
      for (const w of writes) {
        const { event } = await plane.write(WRITER, w, AT);
        expect(event.decision, event.reason).toBe("allow");
      }
      const question = "budget plan review";
      const g = await plane.guard(READER, { question, k: 2, at: AT });
      expect(g.items.map((i) => i.id)).toEqual([id(1), id(2)]);
      // A question with no indexed word matches nothing (card GV35's second
      // review); why-not agrees with the guard, and says when that is so.
      expect((await plane.guard(READER, { question: "why?", at: AT })).items).toEqual([]);
      const before = plane.events().length;
      const none = await plane.explainAbsent(
        READER,
        id(1),
        { text: "why?", at: AT },
        { guard: {} },
      );
      expect(none).toMatchObject({ answered: true, absent: true, stage: "match" });
      expect(none.reason).toContain("common words or symbols alone");
      const why = (n: number) =>
        plane.explainAbsent(READER, id(n), { text: question, at: AT }, { guard: { k: 2 } });

      expect(await why(1)).toMatchObject({ answered: true, absent: false, stage: null });
      // Admitted and fetched, ranked below the cap of 2.
      expect(await why(3)).toMatchObject({
        absent: true,
        stage: "cap-cut",
        policy_id: GUARD_CAP_ID,
      });
      // Live and matched, but the fourth in the fetch's order: out at the fetch's limit of 3.
      expect(await why(4)).toMatchObject({
        absent: true,
        stage: "fetch-cut",
        policy_id: GUARD_FETCH_LIMIT_ID,
      });
      // The word match: "budgets" is not "budget".
      expect(await why(5)).toMatchObject({ absent: true, stage: "match" });
      // The plain read takes it by its substring; a guard of the one word does not.
      expect(await plane.explainAbsent(READER, id(5), { text: "budget", at: AT })).toMatchObject({
        absent: false,
      });
      expect(
        await plane.explainAbsent(READER, id(5), { text: "budget", at: AT }, { guard: { k: 100 } }),
      ).toMatchObject({ absent: true, stage: "match" });
      // The filter's own stage for an item it refuses, wherever the fetch put it.
      expect(await why(6)).toMatchObject({ absent: true, stage: "status" });
      // Nothing recorded, and the answers name no instant of an item.
      expect(plane.events().length).toBe(before);
      for (const n of [3, 4, 5, 6]) expect((await why(n)).reason).not.toMatch(/2026-/);
      db.close();
    });

    test("under the core pipeline with a limit, an admitted item below the limit is rank-cut, not the cap's", async () => {
      // Card GV7's review (a nit): the core pipeline's read limit cuts before
      // the guard's cap is reached, so its rule is the read's rank cut.
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy(),
        newId: () => id(900_000 + ++n),
        retrieval: { pipeline: "core", limit: 1 },
      });
      for (const [i, content] of ["budget plan review", "budget plan", "budget"].entries())
        expect(
          (
            await plane.write(
              WRITER,
              item(i + 1, { scope: "team:a", owner: WRITER.id, content }),
              AT,
            )
          ).event.decision,
        ).toBe("allow");
      const question = "budget plan review";
      const g = await plane.guard(READER, { question, k: 5, at: AT });
      expect(g.items).toHaveLength(1);
      const kept = g.items[0]?.id;
      for (const n of [1, 2, 3]) {
        const why = await plane.explainAbsent(
          READER,
          id(n),
          { text: question, at: AT },
          { guard: { k: 5 } },
        );
        if (id(n) === kept) expect(why).toMatchObject({ absent: false });
        else
          expect(why).toMatchObject({
            absent: true,
            stage: "rank-cut",
            policy_id: ABSENT_RANK_CUT_ID,
          });
      }
      db.close();
    });

    test("an asker who may not know the item exists gets the refusal an unknown id gets", async () => {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy(),
        newId: () => id(900_000 + ++n),
        retrieval: { pipeline: "index" },
      });
      const hidden = item(1, { scope: "person:w", owner: WRITER.id, content: "budget secret" });
      expect((await plane.write(WRITER, hidden, AT)).event.decision).toBe("allow");
      const a = await plane.explainAbsent(READER, id(1), { text: "budget", at: AT }, { guard: {} });
      const b = await plane.explainAbsent(
        READER,
        id(77),
        { text: "budget", at: AT },
        { guard: {} },
      );
      expect(a.answered).toBe(false);
      expect(a.reason.replace(id(1), "X")).toBe(b.reason.replace(id(77), "X"));
      db.close();
    });
  });
});
