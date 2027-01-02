// Acceptance for step-0 task S0.8 (layer 3, replay): for any sequence of
// events, the item projection maintained incrementally by appendEvent equals
// the projection rebuilt from the event log alone.
//
// One database per backend, migrated once, emptied before each run
// (logEmptier): opening, migrating and dropping a Postgres schema per run
// was about 88% of this test's time on Postgres and timed it out under load
// (card FLAKE). Each run asserts it starts from an empty log: no item, and
// its events numbered from 0. One Db serves every run and every shrink step,
// so a run that loses the Postgres connection fails every later step with
// "this Db is closed" rather than shrinking to a counterexample.
import fc from "fast-check";
import { expect, test } from "vitest";
import { migrate } from "../../src/db/migrate.ts";
import { appendEvent, currentItems, rebuild } from "../../src/events.ts";
import { forEachBackend, logEmptier } from "../db/backends.ts";
import { arbEventInput, arbId, seedFor } from "../generators.ts";

forEachBackend((backend) => {
  const NAME = "rebuild equals incremental for any event sequence";

  test(NAME, () => {
    const sequences = fc
      .uniqueArray(arbId, { minLength: 1, maxLength: 4 })
      .chain((ids) => fc.array(arbEventInput(ids), { maxLength: 30 }));
    const db = backend.migrated();
    try {
      migrate(db);
      const empty = logEmptier(db);
      fc.assert(
        fc.property(sequences, (events) => {
          empty();
          expect(currentItems(db)).toEqual([]);
          events.forEach((e, i) => {
            const appended = appendEvent(db, {
              ...e,
              id: `${e.id.slice(0, 24)}${String(i).padStart(12, "0")}`,
            });
            expect(appended.seq).toBe(i);
          });
          const incremental = currentItems(db);
          rebuild(db);
          expect(currentItems(db)).toEqual(incremental);
        }),
        { numRuns: backend.runs(500), seed: seedFor(NAME) },
      );
    } finally {
      db.close();
    }
  });
});
