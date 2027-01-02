// A setup file of every test project (vitest.shared.ts, card GV59t), run before
// each test file is loaded: the file starts on modules and an environment no
// other file has changed (fresh.ts) and with a temporary folder of its own
// (temp.ts), removed when it ends. The afterAll is the first registered, so it
// runs after every hook of the file.
import { afterAll } from "vitest";
import { freshModules, keepProcess } from "./fresh.ts";
import { closeFileTemp, leftBehind, openFileTemp } from "./temp.ts";

freshModules();
const putBack = keepProcess();
openFileTemp();
afterAll(async () => {
  const left = await closeFileTemp();
  putBack();
  if (left.length > 0) throw new Error(leftBehind(left));
}, 120_000);
