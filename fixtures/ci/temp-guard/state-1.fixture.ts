// Changes what a file may not hand on to the next one in its worker: a helper's
// state, the environment (and the object that is it), the working folder and a
// replaced module.
import { expect, test, vi } from "vitest";
import { count } from "./test/helper.ts";

vi.mock("./source.ts", () => ({ word: "replaced" }));

test("a file that changes everything", async () => {
  expect(count()).toBe(1);
  process.env.TEMP_GUARD_LEFT = "set";
  process.env = { ...process.env };
  // What the next file knows this one by: it ran first, in the same worker.
  Object.assign(globalThis, { tempGuardRanFirst: true });
  process.chdir("..");
  expect((await import("./source.ts")).word).toBe("replaced");
});
