// A server process for single-writer.test.ts (card GV21): it opens the log,
// takes its writer lease, keeps nothing of it but its epoch, collects its
// garbage (a lease is held until it is let go or the process ends, whatever
// the caller keeps), prints one line `held <epoch>` and then waits until it is
// killed, so the test can end its session the way a crash does.
// Usage: node lease-holder.ts sqlite <file>
//        node lease-holder.ts postgres <url> <schema>
import { randomUUID } from "node:crypto";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { takeWriterLease } from "../../src/db/lease.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";

const [backend = "", target = "", schema = ""] = process.argv.slice(2);
const at = "2026-12-25T09:00:00Z";
const holder = `lease-holder pid ${process.pid}`;

function take(): number {
  if (backend !== "postgres")
    return takeWriterLease(openSqlite(target), { token: randomUUID(), holder, at, file: target })
      .epoch;
  return takeWriterLease(openPostgres(target, { schema }), {
    token: randomUUID(),
    holder,
    at,
    connect: () => openPostgres(target, { schema }),
  }).epoch;
}

const epoch = take();
setFlagsFromString("--expose_gc");
const collect = runInNewContext("gc") as () => void;
for (let i = 0; i < 3; i++) {
  await new Promise((done) => setImmediate(done));
  collect();
}
process.stdout.write(`held ${epoch}\n`);
// Held until the process is killed: the session ends with it.
setInterval(() => {}, 60_000);
