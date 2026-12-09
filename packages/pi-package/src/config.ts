// How the Engram pi package finds its workspace (card PX3). A pi package
// takes no flags, so the same names the engram CLI reads are environment
// variables here; every default keeps the store inside the project and the
// log where the CLI keeps it.
import { join, resolve } from "node:path";
import { type Actor, Scope } from "@engram/core";

export interface PackageConfig {
  /** Store root, resolved against the project (ENGRAM_ROOT; default .engram/memory). */
  root: string;
  /** Store kind for the workspace opener (ENGRAM_STORE; files when unset). */
  store?: string;
  /** Policy preset or file (ENGRAM_POLICY; the opener's default when unset). */
  policy?: string;
  /** The owner a files store is adopted as. */
  owner: string;
  /** Who the session acts as; the extension adds `source: "model"`. */
  actor: Actor;
  /**
   * Card TW17: the twin responder's tools (ENGRAM_TWIN_ANSWER=on), for a
   * session that answers colleagues' asks of its person's twin; absent
   * unless set, so the session's tools are what they were.
   */
  twinAnswer?: true;
  /** Card TW19: the extension's voice tools (ENGRAM_VOICE=on); absent otherwise. */
  voice?: true;
}

/** ENGRAM_TWIN_ANSWER's words: on or off, and their usual spellings. */
const SWITCH_ON = new Set(["1", "on", "true", "yes"]);
const SWITCH_OFF = new Set(["", "0", "off", "false", "no"]);

/** A principal-safe owner id from a login name: characters a scope refuses become "-". */
export function ownerFromLogin(login: string): string {
  const safe = login.replace(/[^A-Za-z0-9._-]/g, "-");
  return safe === "" ? "local" : safe;
}

/**
 * Reads ENGRAM_ROOT, ENGRAM_STORE, ENGRAM_POLICY, ENGRAM_OWNER, ENGRAM_AS,
 * ENGRAM_MEMBER (comma separated scopes), ENGRAM_TWIN_ANSWER (on or off,
 * card TW17) and ENGRAM_VOICE (on turns the voice tools on, card TW19).
 * Throws on a member that is not a scope, or a switch that is neither on
 * nor off, so a bad setting fails the extension load instead of a later
 * call.
 */
export function packageConfig(
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
  login: string,
): PackageConfig {
  const owner = env.ENGRAM_OWNER || ownerFromLogin(login);
  const id = env.ENGRAM_AS || `person:${owner}`;
  const ownScope = Scope.safeParse(id).success ? id : undefined;
  const members = (env.ENGRAM_MEMBER ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter((m) => m !== "");
  for (const m of members)
    if (!Scope.safeParse(m).success) throw new Error(`ENGRAM_MEMBER: ${m} is not a scope`);
  const memberships = members.length > 0 ? members : ownScope ? [ownScope] : [];
  const twin = (env.ENGRAM_TWIN_ANSWER ?? "").trim().toLowerCase();
  if (!SWITCH_ON.has(twin) && !SWITCH_OFF.has(twin))
    throw new Error(`ENGRAM_TWIN_ANSWER: ${twin} is neither on nor off`);
  // An actor reads at its own scope's level, as the CLI's buildActor does.
  const level = (
    ownScope ? (ownScope === "org" ? "org" : ownScope.split(":")[0]) : "person"
  ) as Actor["level"];
  return {
    root: resolve(cwd, env.ENGRAM_ROOT || join(".engram", "memory")),
    ...(env.ENGRAM_STORE ? { store: env.ENGRAM_STORE } : {}),
    ...(env.ENGRAM_POLICY ? { policy: env.ENGRAM_POLICY } : {}),
    owner,
    actor: { id, level, memberships },
    ...(SWITCH_ON.has(twin) ? { twinAnswer: true as const } : {}),
    ...(env.ENGRAM_VOICE === "on" ? { voice: true as const } : {}),
  };
}

/**
 * The files the extension guards as governing the session (card RV5,
 * RV-SRF-3): the log when it is a SQLite file, with its -wal, -shm and
 * -journal files; the project's pi folder (`.pi/`: settings, extensions,
 * prompts); and pi's own agent folder (user settings, extensions, sessions).
 * A Postgres log or an in-memory one has no file to guard.
 */
export function protectedPaths(options: {
  /** The log's SQLite path, or undefined for one that is not a file. */
  logPath: string | undefined;
  cwd: string;
  /** pi's project folder name (CONFIG_DIR_NAME, `.pi`). */
  configDir: string;
  /** pi's agent folder (getAgentDir()). */
  agentDir: string;
}): string[] {
  const log =
    options.logPath === undefined
      ? []
      : ["", "-wal", "-shm", "-journal"].map((suffix) => `${options.logPath}${suffix}`);
  return [...log, join(options.cwd, options.configDir), options.agentDir];
}
