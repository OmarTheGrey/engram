import { onTestFinished } from "vitest";
import { setVariable, TMP_VARS, tempFolder } from "./temp.ts";

/**
 * Points the temporary folder at a new one for the rest of the test that calls
 * it, and returns it: for a test that looks at what is left there, which must
 * not see what another test of its file made or still makes.
 */
export function ownTemp(): string {
  const dir = tempFolder("own-");
  const saved = TMP_VARS.map((k) => [k, process.env[k]] as const);
  for (const k of TMP_VARS) process.env[k] = dir;
  onTestFinished(() => {
    for (const [k, v] of saved) setVariable(k, v);
  });
  return dir;
}
