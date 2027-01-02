// Runs after state-1.fixture.ts in the same worker, and meets none of it.
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { word } from "./source.ts";
import { count } from "./test/helper.ts";

test("a file that finds everything as it was", () => {
  if (process.env.TEMP_GUARD_TWO === "1")
    expect(globalThis, "the other file ran first, in this worker").toHaveProperty(
      "tempGuardRanFirst",
    );
  expect(count()).toBe(1);
  expect(process.env.TEMP_GUARD_LEFT).toBeUndefined();
  // The process's own environment makes a string of what it is given; a plain object keeps it.
  Object.assign(process.env, { TEMP_GUARD_NUMBER: 1 });
  expect(process.env.TEMP_GUARD_NUMBER).toBe("1");
  expect(process.cwd()).toBe(resolve(import.meta.dirname));
  expect(word).toBe("real");
});
