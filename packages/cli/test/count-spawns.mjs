// Loaded before the program by ./processes.ts: writes the words of every
// program this process starts, a line each.
import childProcess from "node:child_process";
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const { spawn } = childProcess;
childProcess.spawn = (command, args, options) => {
  appendFileSync(process.env.ENGRAM_TEST_COUNT, `${JSON.stringify([command, ...args])}\n`);
  return spawn(command, args, options);
};
syncBuiltinESMExports();
