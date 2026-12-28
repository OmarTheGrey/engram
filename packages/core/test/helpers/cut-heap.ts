// Card GV68's small-heap process (test/unit/log/cut-heap.test.ts runs it under
// --max-old-space-size): the log at argv[2], under shred, rolled up to its
// head, sealed, verified with every file, and its projection rebuilt, each
// file held to argv[3] entries. Prints what it did as one JSON line; a process
// that ran out of memory prints none. argv[4], `write:<n>` or `committed:<n>`,
// kills the process as the n-th cut's file has been written, inside its
// transaction, or after its commit, the rollup's and the seal's counted
// together. argv[5] bounds a file's characters and argv[6] a snapshot's.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getHeapStatistics } from "node:v8";
import { openSqlite } from "../../src/db/sqlite.ts";
import { rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyWithCuts } from "../../src/log/cut.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "./chain.ts";

const path = process.argv[2] as string;
const events = Number(process.argv[3]);
const [killAt, killN] = (process.argv[4] ?? "").split(":");
const killed = (at: string, n: number) => {
  if (at === killAt && n === Number(killN)) process.kill(process.pid, "SIGKILL");
};
const folder = join(dirname(path), "cuts");
mkdirSync(folder, { recursive: true });
const db = openSqlite(path);
try {
  keepChain(db, seededKeeper(1));
  const signer = fixedSigner();
  const names: string[] = [];
  const options = {
    at: "2026-10-25T12:00:00Z",
    signer,
    verify: ed25519Check,
    limits: {
      events,
      ...(process.argv[5] === undefined ? {} : { chars: Number(process.argv[5]) }),
    },
    ...(process.argv[6] === undefined ? {} : { maxSnapshotChars: Number(process.argv[6]) }),
    write: (name: string, bytes: Uint8Array) => {
      writeFileSync(join(folder, name), bytes);
      names.push(name);
      killed("write", names.length);
    },
    committed: () => killed("committed", names.length),
  };
  const rollup = rollupReads(db, options);
  const seal = sealSegment(db, { ...options, policy: { erasure: { mode: "shred" } } });
  const files = names.map((name) => ({
    name,
    get bytes() {
      return readFileSync(join(folder, name));
    },
  }));
  const report = verifyWithCuts(db, files, { verify: ed25519Check, pin: signer.key });
  process.stdout.write(
    `${JSON.stringify({
      heap_limit: getHeapStatistics().heap_size_limit,
      rollups: rollup.cuts.length,
      moved: rollup.events,
      segments: seal.cuts.length,
      held: seal.events,
      raw_bytes: rollup.raw_bytes + seal.raw_bytes,
      first_break: report.first_break,
      files_ok: report.segments.ok,
      projection: verifyProjection(db).verdict,
      from: rebuild(db).from,
      replayed: rebuild(db, { snapshots: false }).replayed,
    })}\n`,
  );
} finally {
  db.close();
}
