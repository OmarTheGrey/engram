// How the Engram pi package finds its workspace (card PX3). A pi package
// takes no flags, so the same names the engram CLI reads are environment
// variables here; every default keeps the store inside the project and the
// log where the CLI keeps it.
import { readFileSync } from "node:fs";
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
  /**
   * Card GV35: what ENGRAM_GUARD and ENGRAM_GUARD_K say of the guard before
   * each prompt: `off`, or a deadline and cap (each absent when not named,
   * so the profile's or the default fills it). Absent when neither is set,
   * so the profile's own setting holds (sessionGuard).
   */
  guard?: "off" | { deadline_ms?: number; k?: number };
}

/** The guard's deadline in ms when the guard is on and nothing names another (card GV35; ADR 0073 decision 5's budget). */
export const GOVERN_DEADLINE_MS = 50;

/** What the guard before each prompt is given (the pi extension's `guard` option). */
export interface SessionGuard {
  deadline_ms: number;
  k?: number;
  /** Always the plane's text index (card GV5), so a prompt in a person's own words finds what it asks about. */
  retrieval: "index";
}

/** profiles/session.json: the session's options per profile, by policy id (card GV35). */
export type SessionProfiles = Record<string, { guard?: SessionGuard } | undefined>;

/** Reads profiles/session.json, the session options each profile turns on (card GV35). */
export function loadSessionProfiles(): SessionProfiles {
  const parsed = JSON.parse(
    readFileSync(new URL("../profiles/session.json", import.meta.url), "utf8"),
  ) as Record<string, unknown>;
  const { $comment: _comment, ...profiles } = parsed;
  return profiles as SessionProfiles;
}

/**
 * The guard before each prompt for a session under the policy `policyId`
 * (card GV35): the profile's own (profiles/session.json; the Govern profile,
 * profile.knowledge, at 50 ms), changed by ENGRAM_GUARD and ENGRAM_GUARD_K:
 * `off` none; a deadline or cap named takes the place of the profile's, and
 * one left unnamed is the profile's, else GOVERN_DEADLINE_MS and the guard's
 * default cap. Every such guard matches by the plane's text index. Undefined: the session reads before each prompt, as before.
 * Which session options a profile turns on is wiring, not policy: the plane
 * decides every guard the same way whatever turned it on.
 */
export function sessionGuard(
  configured: PackageConfig["guard"],
  policyId: string,
  profiles: SessionProfiles,
): SessionGuard | undefined {
  if (configured === "off") return undefined;
  const own = profiles[policyId]?.guard;
  if (configured === undefined) return own === undefined ? undefined : { ...own };
  const k = configured.k ?? own?.k;
  return {
    deadline_ms: configured.deadline_ms ?? own?.deadline_ms ?? GOVERN_DEADLINE_MS,
    ...(k === undefined ? {} : { k }),
    retrieval: "index",
  };
}

/** ENGRAM_GUARD and ENGRAM_GUARD_K read (card GV35): undefined when neither is set. */
function guardOf(env: Readonly<Record<string, string | undefined>>): PackageConfig["guard"] {
  const raw = (env.ENGRAM_GUARD ?? "").trim().toLowerCase();
  const rawK = (env.ENGRAM_GUARD_K ?? "").trim();
  if (raw === "" && rawK === "") return undefined;
  let k: number | undefined;
  if (rawK !== "") {
    k = /^\d+$/.test(rawK) ? Number(rawK) : Number.NaN;
    if (!Number.isInteger(k) || k < 1 || k > 100)
      throw new Error(`ENGRAM_GUARD_K: ${rawK} is not a cap from 1 to 100`);
  }
  if (raw === "off") {
    if (k !== undefined) throw new Error("ENGRAM_GUARD_K: set, but ENGRAM_GUARD is off");
    return "off";
  }
  if (raw === "" || raw === "on") return k === undefined ? {} : { k };
  const deadline = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isFinite(deadline) || deadline > 60_000)
    throw new Error(
      `ENGRAM_GUARD: ${raw} is neither off, on nor a deadline in milliseconds from 0 to 60000`,
    );
  return { deadline_ms: deadline, ...(k === undefined ? {} : { k }) };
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
 * card TW17), ENGRAM_VOICE (on turns the voice tools on, card TW19), and
 * ENGRAM_GUARD (off, on, or a deadline in ms) with ENGRAM_GUARD_K (a cap,
 * 1 to 100), card GV35.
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
  const guard = guardOf(env);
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
    ...(guard === undefined ? {} : { guard }),
  };
}

/**
 * The files the extension guards as governing the session (card RV5,
 * RV-SRF-3): the log when it is a SQLite file, with its -wal, -shm and
 * -journal files and its writer lease's lock file (.lease, card GV21); the
 * project's pi folder (`.pi/`: settings, extensions,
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
      : ["", "-wal", "-shm", "-journal", ".lease"].map((suffix) => `${options.logPath}${suffix}`);
  return [...log, join(options.cwd, options.configDir), options.agentDir];
}
