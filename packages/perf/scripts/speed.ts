// `make speed` (card GV59). LIST=1 prints the inventory: counts per surface
// and class, then every entry with its budget class, what its cost grows
// with and how it is run; JSON=1 the same as data; SURFACE=, CLASS= and
// ENTRY= narrow it. The timed run is card GV59b's and is not built.
import { parseArgs } from "node:util";
import { inventory } from "../src/inventory.ts";
import { asJson, asText, filtered } from "../src/list.ts";

const USAGE =
  "usage: make speed LIST=1 [JSON=1] [SURFACE=<surface>] [CLASS=<class>] [ENTRY=<id>], or speed.ts --list [--json] [--surface <surface>] [--class <class>] [--entry <id>]";
const parsed = () => {
  try {
    return parseArgs({
      options: {
        list: { type: "boolean" },
        json: { type: "boolean" },
        surface: { type: "string" },
        class: { type: "string" },
        entry: { type: "string" },
      },
    }).values;
  } catch (e) {
    process.stderr.write(`make speed: ${(e as Error).message}\n${USAGE}\n`);
    return undefined;
  }
};
// The listing is long and read through `head` or a pager: one that stops reading is no error.
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code !== "EPIPE") throw e;
});
const values = parsed();
if (values === undefined) process.exitCode = 2;
else if (values.list !== true) {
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
