// `make speed` (card GV59). LIST=1 prints the inventory: counts per surface
// and class, then every entry with its budget class, what its cost grows
// with and how it is run; JSON=1 the same as data; SURFACE=, CLASS= and
// ENTRY= narrow it. The timed run is card GV59b's and is not built.
import { parseArgs } from "node:util";
import { inventory } from "../src/inventory.ts";
import { asJson, asText, filtered } from "../src/list.ts";

const { values } = parseArgs({
  options: {
    list: { type: "boolean" },
    json: { type: "boolean" },
    surface: { type: "string" },
    class: { type: "string" },
    entry: { type: "string" },
  },
});
if (values.list !== true) {
  process.stderr.write(
    "make speed: the timed run is card GV59b's and is not built yet; make speed LIST=1 lists what it will time\n",
  );
  process.exitCode = 2;
} else
  try {
    const entries = filtered(await inventory(), values);
    process.stdout.write(
      values.json === true ? `${JSON.stringify(asJson(entries), null, 2)}\n` : asText(entries),
    );
  } catch (e) {
    process.stderr.write(`make speed: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  }
