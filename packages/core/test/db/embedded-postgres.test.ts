// Card GV21: a run whose tests all passed must exit 0. On Windows a Postgres
// child process holds the server's data folder for a moment after the server
// is gone, and the teardown's single attempt to remove it failed the run
// (EBUSY). The removal waits, a bounded time, for the holder to go.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { removeServerFolder } from "./embedded-postgres.ts";

test("a server folder another process still holds is removed once that process lets it go", async () => {
  const root = mkdtempSync(join(tmpdir(), "engram-pg-"));
  const data = join(root, "data");
  mkdirSync(data);
  // A process whose current folder is `data`: Windows refuses to remove it.
  const holder = spawn(
    process.execPath,
    ["-e", "process.stdout.write('held'); setTimeout(() => {}, 1000)"],
    { cwd: data, stdio: ["ignore", "pipe", "ignore"] },
  );
  await new Promise((held) => holder.stdout?.once("data", held));
  await removeServerFolder(root);
  expect(existsSync(root)).toBe(false);
});
