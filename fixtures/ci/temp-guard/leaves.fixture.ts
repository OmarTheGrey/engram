// Leaves two folders it made by hand: every test passes, and the file fails.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";

test("passes, and leaves a folder", () => {
  mkdtempSync(join(tmpdir(), "left-by-hand-"));
});

test("passes, and a process it starts leaves another", async () => {
  const { execFileSync } = await import("node:child_process");
  const script = `fs.mkdtempSync(path.join(os.tmpdir(), "left-by-a-child-"))`;
  execFileSync(process.execPath, ["-e", script]);
});
