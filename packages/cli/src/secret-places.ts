// The places Engram's own files lie (card E8.20, ADR 0062; its review's
// findings E8.20-1 to E8.20-3), named once so the MCP tools that read and
// write files and the PreToolUse hook that guards them agree:
//
//   - the workspace's `.engram` folder: the SQLite log's folder when that
//     folder is named `.engram`, else <home>/.engram (never the log's folder
//     as such: a log at <home>/engram.db makes no tool folder of the home);
//   - in it, `secrets/` (a created API key's file), `exports/` and `audit/`
//     (a tool's outputs), `cuts/` (a rollup's or segment's file, which holds
//     other actors' read events or the chain's bodies, card GV18),
//     `keys.json` (the default key file) and `ingest/` (the person's source
//     cache, card TW21);
//   - <home>/.engram-keys: operator and signing keys, outside the log's
//     folder and any repository, as ADR 0051 asks of an operator key;
//   - the store roots, the log and its -wal, -shm and -journal files, and the
//     writer lease's lock file beside it (card GV21);
//   - the harness config files the hook protects (.mcp.json,
//     .claude/settings*.json, .codex/config.toml, .codex/hooks.json in the
//     project; the user's ~/.claude/settings*.json, ~/.claude.json and
//     $CODEX_HOME's config.toml and hooks.json).
//
// `protectedPlaces` lists them; `protectedHit` says whether a path is one of
// them or under one, judged by real path and without case where the file
// system ignores it. The tools refuse every file argument that hits one,
// except the kinds a use allows (a key argument may name a key; a log
// argument the log; a verification its own output); the hook guards them all.
import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { INGEST_FOLDER, workspaceDotEngram } from "@engram/core/places";

/** The folder in the workspace's `.engram` a created API key's file goes in. */
export const SECRETS_FOLDER = "secrets";
/** The folder under the home an operator or signing key goes in. */
export const KEY_FOLDER = ".engram-keys";
/** The folders in the workspace's `.engram` the tools write their outputs to. */
export const EXPORTS_FOLDER = "exports";
export const AUDIT_FOLDER = "audit";
/**
 * The folder in the workspace's `.engram` a cut's file goes in (card GV18):
 * a rollup holds every actor's read events and explanation rows, a segment
 * the chain's bodies, so the MCP tools write a cut nowhere else and the hook
 * keeps an agent's shell and file tools out (GV18's fifth review).
 */
export const CUTS_FOLDER = "cuts";

/** What kind of place a protected path is; a use of a path may allow some kinds. */
export type PlaceKind =
  | "store"
  | "log"
  | "secrets"
  | "keys"
  | "output"
  | "keyfile"
  | "harness"
  | "cache";

export interface Places {
  home: string;
  project: string;
  /** The SQLite log file on this machine, absolute; undefined for none (Postgres, a server, memory). */
  log?: string | undefined;
  /** The store roots, absolute: folders, or a file (mcp-memory). */
  roots?: readonly string[];
  /** $CODEX_HOME, else <home>/.codex. */
  codexHome?: string;
}

/** The workspace's `.engram` folder: the log's folder when it is named `.engram`, else <home>/.engram (core's rule since card TW21). */
export { workspaceDotEngram };

/** Every protected place, each with its kind and a name for a refusal. */
export function protectedPlaces(p: Places): { path: string; kind: PlaceKind; what: string }[] {
  const dotEngrams = [...new Set([workspaceDotEngram(p.log, p.home), join(p.home, ".engram")])];
  const codexHome = p.codexHome ?? join(p.home, ".codex");
  return [
    ...(p.roots ?? []).map((path) => ({ path, kind: "store" as const, what: "a store root" })),
    ...(p.log === undefined
      ? []
      : ["", "-wal", "-shm", "-journal", ".lease"].map((s) => ({
          path: `${p.log}${s}`,
          kind: "log" as const,
          what: "the event log",
        }))),
    ...dotEngrams.flatMap((d) => [
      { path: join(d, SECRETS_FOLDER), kind: "secrets" as const, what: "the secrets folder" },
      { path: join(d, EXPORTS_FOLDER), kind: "output" as const, what: "the exports folder" },
      { path: join(d, AUDIT_FOLDER), kind: "output" as const, what: "the audit folder" },
      // Card GV18: a cut's file holds other actors' read events and
      // explanation rows; a verification may read it (an artifact).
      { path: join(d, CUTS_FOLDER), kind: "output" as const, what: "the cuts folder" },
      // Card TW21: the person's source cache, which a span check trusts; no
      // path argument may name it, and the hook keeps an agent's tools out.
      { path: join(d, INGEST_FOLDER), kind: "cache" as const, what: "the ingest source cache" },
      { path: join(d, "keys.json"), kind: "keyfile" as const, what: "the key file" },
    ]),
    // The hook guarded `secrets/` beside any SQLite log before the review; kept.
    ...(p.log === undefined
      ? []
      : [
          {
            path: join(dirname(p.log), SECRETS_FOLDER),
            kind: "secrets" as const,
            what: "the secrets folder",
          },
        ]),
    { path: join(p.home, KEY_FOLDER), kind: "keys", what: "the key folder" },
    ...[
      join(p.project, ".mcp.json"),
      join(p.project, ".claude", "settings.json"),
      join(p.project, ".claude", "settings.local.json"),
      join(p.project, ".codex", "config.toml"),
      join(p.project, ".codex", "hooks.json"),
      join(p.home, ".claude", "settings.json"),
      join(p.home, ".claude", "settings.local.json"),
      join(p.home, ".claude.json"),
      join(codexHome, "config.toml"),
      join(codexHome, "hooks.json"),
    ].map((path) => ({ path, kind: "harness" as const, what: "a harness config file" })),
  ];
}

const fold = (p: string) =>
  process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p;

/**
 * `p` as the file system reaches it: its longest existing part resolved
 * through links, junctions and short names, the rest appended as given.
 */
export function canonical(p: string): string {
  let head = resolve(p);
  const rest: string[] = [];
  for (;;) {
    try {
      return join(realpathSync.native(head), ...rest.reverse());
    } catch {
      const up = dirname(head);
      if (up === head) return resolve(p);
      rest.push(basename(head));
      head = up;
    }
  }
}

/** Whether `inner` is `outer` or below it, both canonical, without case where the file system ignores it. */
export function within(outer: string, inner: string): boolean {
  const rel = relative(fold(outer), fold(inner));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.startsWith(sep));
}

/**
 * The protected place `path` is or lies under, unless its kind is in
 * `allow`; undefined when it is none. Judged by real path.
 */
export function protectedHit(
  p: Places,
  path: string,
  allow: readonly PlaceKind[] = [],
): { path: string; kind: PlaceKind; what: string } | undefined {
  const real = canonical(path);
  return protectedPlaces(p).find(
    (place) => !allow.includes(place.kind) && within(canonical(place.path), real),
  );
}

/** The folders the hook guards beyond the log it writes to and the store roots it is given. */
export function guardedPaths(p: Places): string[] {
  return [
    ...new Set(
      protectedPlaces(p)
        .filter((place) => place.kind !== "store" && place.kind !== "log")
        .map((place) => place.path),
    ),
  ];
}
