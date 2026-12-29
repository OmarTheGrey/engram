// The work folder's one lock (card GV59b): two runs over the same worlds put
// each other's back while a sample is taken, and both would be written down as
// times. A run that died leaves its file, which names a process that is gone.
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeSync,
} from "node:fs";
import { basename, join } from "node:path";

const LOCK = "run.lock";

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // It is there and another person's.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Takes a work folder for this run, refusing while another has it; what it returns gives it back. */
export function locked(dir: string): () => void {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, LOCK);
  for (let tries = 0; ; tries++)
    try {
      const file = openSync(path, "wx");
      writeSync(file, String(process.pid));
      closeSync(file);
      return () => rmSync(path, { force: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const pid = Number(readFileSync(path, "utf8"));
      if (alive(pid) || tries > 0)
        throw new Error(
          `another run of the harness, process ${pid}, has ${dir}: wait for its end, or remove ${path} when that process is none`,
        );
      rmSync(path, { force: true });
    }
}

/** What the harness makes in a work folder: a folder a world's identity, and these in it. */
const WORLDS = /^[0-9a-f]{16}$/;
const MADE =
  /^((partitions-)?(sqlite|postgres)-(small|middle|large)|postgres|scratch|scouted\.json)$/;

/**
 * Removes the work folder, some 4 GB with the keys made for its worlds. It
 * must have the harness's own name, no run may have it, and nothing may be in
 * it that the harness did not make: else it is left whole, naming what that is.
 */
export function cleaned(dir: string): void {
  if (basename(dir) !== "engram-speed")
    throw new Error(`${dir} is not named engram-speed: only the harness's own folder is removed`);
  if (!existsSync(dir)) return;
  const give = locked(dir);
  try {
    const worlds = readdirSync(dir).filter((name) => name !== LOCK);
    const other = [
      ...worlds.filter((name) => !WORLDS.test(name)),
      ...worlds
        .filter((name) => WORLDS.test(name))
        .flatMap((w) =>
          readdirSync(join(dir, w)).flatMap((name) => (MADE.test(name) ? [] : [join(w, name)])),
        ),
    ];
    if (other.length > 0)
      throw new Error(`${dir} holds what the harness did not make, so it is left: ${other}`);
    for (const w of worlds) rmSync(join(dir, w), { recursive: true, force: true, maxRetries: 20 });
  } finally {
    give();
  }
  rmdirSync(dir);
}
