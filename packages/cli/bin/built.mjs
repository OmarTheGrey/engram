// Whether the built form of the CLI may be used (card GV59c, ADR 0075). The
// build (../scripts/bundle.ts) puts the bundle into a folder of its own under
// dist/ and names it in dist/built.json, with every file it was made from and
// every file it is made of. It is current when each source still holds what
// was bundled and each of its own files is whole, and it is used in no other
// case: the source runs instead.
//
// A source with the size and the time it had is taken as unchanged; one with
// another time is read and hashed, since a checkout touches files it does not
// change. What was installed is told by pnpm's own record of it
// (node_modules/.pnpm/lock.yaml), so a file edited by hand inside
// node_modules is not seen here. Of the built files, those the hook starts
// from are read and hashed at each start of a hook, being few and small; for
// any other command each one's size is looked at, and `engram doctor` and the
// build itself hash them all.
//
// Plain JavaScript, and in a file of its own: the launcher, the build and
// `engram doctor` ask the same question the same way, and Node starts a .mjs
// without loading its type stripper. The types are in ./built.d.mts.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The checkout this file belongs to. */
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
/** Where the built form lies. */
export const DIST = join(REPO, "packages", "cli", "dist");
export const FORMAT = 2;

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The first of `outputs` that is not in `folder` as it was written, or undefined when all are; `hashed` reads them too. */
export function damaged(folder, outputs, hashed) {
  for (const [name, size, hash] of outputs) {
    const file = join(folder, name);
    if (statSync(file, { throwIfNoEntry: false })?.size !== size) return name;
    if (hashed && sha256(readFileSync(file)) !== hash) return name;
  }
  return undefined;
}

/**
 * The built form in `dist`, as it stands now. `part` is what is about to run:
 * the hook, whose few files alone must then be as they were, or anything else.
 * `hashed` reads every built file, not its size alone.
 */
export function builtForm(part = "all", dist = DIST, hashed = part === "hook") {
  let built;
  try {
    built = JSON.parse(readFileSync(join(dist, "built.json"), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return { state: "absent" };
    return { state: "stale", why: "dist/built.json cannot be read" };
  }
  const stale = (why) => ({ state: "stale", why });
  try {
    if (built.format !== FORMAT) return stale("it was made by another version");
    const of = (list, hook) => (part === "hook" ? hook.map((i) => list[i]) : list);
    const inputs = of(built.inputs, built.hook);
    const outputs = of(built.outputs, built.hookOutputs);
    if (inputs.length === 0 || outputs.length === 0) return stale("dist/built.json names no file");
    let touched = 0;
    for (const [path, size, mtimeMs, hash] of inputs) {
      const file = join(REPO, path);
      const now = statSync(file, { throwIfNoEntry: false });
      if (now === undefined) return stale(`${path} is gone`);
      if (now.size === size && now.mtimeMs === mtimeMs) continue;
      if (now.size !== size || sha256(readFileSync(file)) !== hash)
        return stale(`${path} has changed`);
      touched++;
    }
    const folder = join(dist, built.folder);
    if (!outputs.some(([name]) => name === built.entry)) return stale("dist/built.json is damaged");
    const broken = damaged(folder, outputs, hashed);
    if (broken !== undefined) return stale(`its file ${broken} is damaged or gone`);
    return {
      state: "current",
      entry: join(folder, built.entry),
      cache: join(folder, "cache"),
      touched,
    };
  } catch (e) {
    return stale(e instanceof Error ? e.message : String(e));
  }
}
