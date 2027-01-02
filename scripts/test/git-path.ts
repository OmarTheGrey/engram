// The git a test run starts (card GV59t). On Windows the git.exe an installation
// puts on the path, Git\cmd\git.exe, is a small program that starts the real
// one, Git\mingw64\bin\git.exe, and waits for it: two processes for every git
// command, and the suites over Letta's repositories run some nine thousand.
// The run's path names the real one first. Nothing else of it changes, and off
// Windows nothing at all.
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

/**
 * The variables that turn git's automatic maintenance off, after any settings
 * `env` already carries. Every commit starts that process to ask whether the
 * repository needs packing, about a third of a commit's time here; it does
 * nothing below some 6,700 loose objects, and no test makes a tenth of them.
 */
export function noAutoMaintenance(env: NodeJS.ProcessEnv): Record<string, string> {
  const n = Number(env.GIT_CONFIG_COUNT ?? 0) || 0;
  return {
    GIT_CONFIG_COUNT: String(n + 1),
    [`GIT_CONFIG_KEY_${n}`]: "maintenance.auto",
    [`GIT_CONFIG_VALUE_${n}`]: "false",
  };
}

/** `path` with each Git\cmd folder preceded by the folder of the git it starts. */
export function realGitFirst(
  path: string,
  platform: string = process.platform,
  there: (file: string) => boolean = existsSync,
): string {
  if (platform !== "win32") return path;
  const out: string[] = [];
  for (const folder of path.split(delimiter)) {
    if (/[\\/]cmd[\\/]?$/i.test(folder) && there(join(folder, "git.exe"))) {
      const real = join(folder, "..", "mingw64", "bin");
      if (there(join(real, "git.exe")) && !out.includes(real)) out.push(real);
    }
    out.push(folder);
  }
  return out.join(delimiter);
}
