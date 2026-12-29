// `run` for the processes a hook starts itself, `engram hook decide` and
// `engram hook late` (card GV59c): what run.ts does with them, without the
// registry of every other command. A usage error is still run.ts's to say; it
// is found before the call is read, so the words are given to it again.
import { UsageError } from "@engram/server/db-target";
import { hookCommand } from "./hook.ts";
import type { Io } from "./run.ts";
import { drainExports } from "./sending.ts";

export async function run(argv: string[], io: Io): Promise<number> {
  try {
    return await hookCommand(argv.slice(1), io);
  } catch (e) {
    if (e instanceof UsageError) return (await import("./run.ts")).run(argv, io);
    io.err(`engram hook: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  } finally {
    await drainExports();
  }
}
