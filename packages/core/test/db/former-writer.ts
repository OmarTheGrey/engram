// A second process for approval-tables.test.ts (card GV59d2): it opens the log
// a test holds open, does one thing to it through a plane of its own, and
// ends. Usage: node former-writer.ts sqlite <path> | postgres <url> <schema>,
// then rewrite <item number> | refuse <item number>.
import { createFakeAdapter } from "@engram/adapters";
import { openPostgres } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { itemById } from "../../src/items.ts";
import { createPlane } from "../../src/plane.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { actor, POLICY } from "../unit/plane/former-policy.ts";
import { AT, id } from "../unit/plane/helpers.ts";

const args = process.argv.slice(2);
const db =
  args.shift() === "sqlite"
    ? openSqlite(args.shift() as string)
    : openPostgres(args.shift() as string, { schema: args.shift() as string });
try {
  const [what, number] = args;
  let n = 100 * Number(number);
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: POLICY,
    newId: () => id(990_000 + ++n),
  });
  const was = itemById(db, id(Number(number))) as MemoryItem;
  const { event } =
    what === "rewrite"
      ? await plane.write(
          actor(was.owner.slice("person:".length)),
          {
            ...was,
            content: "something else",
            version: was.version + 1,
            store_ref: null,
          } as MemoryItem,
          AT,
        )
      : await plane.refuse(actor("ada"), was.id, "no", AT);
  process.stdout.write(`${event.decision} ${event.policy_id}\n`);
} finally {
  db.close();
}
