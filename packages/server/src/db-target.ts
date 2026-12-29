// Where a command's event log lies (ADR 0024), from its flags and the
// environment, and what may be printed of it. Out of workspace.ts since card
// GV59c, which loads the plane: the hook asks this before every shell command
// an agent runs, and this loads nothing. workspace.ts exports it all as before.
import { join, resolve } from "node:path";

/** Bad input: printed with the command name, exit code 2. */
export class UsageError extends Error {}

/**
 * The event log when --db is not given: per user, under the home folder, so
 * dogfood content never lands inside a repository by default (AGENTS.md
 * rule 12, decision D9). `home` comes from the Io, injected in tests.
 */
export const defaultDb = (home: string) => join(home, ".engram", "engram.db");
export const MEMORY_DB = ":memory:";

/** The variable that names the event log when --db is not given (ADR 0024). */
export const DB_URL_ENV = "ENGRAM_DB_URL";

/**
 * Where an event log lives: SQLite in memory, a SQLite file, or a Postgres
 * database (ADR 0024). `label` is what the CLI prints: the path, or the URL
 * with its userinfo and every secret-like query parameter replaced by `***`.
 * `source` says where the target came from, so a hint can say how to name it
 * again without printing a secret.
 */
export type DbTarget = (
  | { backend: "sqlite"; path: string }
  | { backend: "postgres"; url: string }
) & { label: string; source: "flag" | "env" | "default" };

/** Any `scheme://`: a URL, never a SQLite path. */
const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const POSTGRES_SCHEMES = new Set(["postgres", "postgresql"]);
/**
 * Query keys whose value is printed as given: connection settings that carry
 * no credential. Every other value is printed as `***`. `options` is not here:
 * it can carry `-c` settings.
 */
const SHOWN_PARAMS = new Set([
  "sslmode",
  "application_name",
  "connect_timeout",
  "target_session_attrs",
]);
/** Below this length a secret is scrubbed only as a whole token, so it cannot garble a message. */
const SHORT_SECRET = 4;

/** One host of the authority: a DNS name or an IPv4 address, with an optional port. */
const HOST_PORT = /^([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)?(?::([0-9]{1,5}))?$/;
/** A bracketed IPv6 host, which postgres.js cannot connect to (it splits the host on `:`). */
const IPV6 = /^\[[0-9A-Fa-f:.]*\](?::[0-9]{1,5})?$/;
/** A database name: letters, digits, `_`, `-`, `.`, `$` and percent-escapes. */
const DB_NAME = /^(?:[A-Za-z0-9_.$-]|%[0-9A-Fa-f]{2})*$/;
const QUERY_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

const safeDecode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** A Postgres URL that parsed cleanly; only these parts are ever printed or scrubbed. */
interface ParsedUrl {
  scheme: string;
  /** The raw userinfo, printed as `***` whenever present. */
  userinfo: string | undefined;
  /** host[:port] list, as written: the only part of the authority printed. */
  hosts: string;
  /** The database name, without its `/`. */
  db: string | undefined;
  query: { key: string; value: string }[] | undefined;
  fragment: string | undefined;
}

/** A URL refused as unparseable: nothing after the scheme is printed. */
export class UnparseableUrl extends Error {}
/** A URL whose host is a bracketed IPv6 address. */
export class Ipv6Host extends Error {}

/**
 * Parses `scheme://[userinfo@]host[:port][,host[:port]...][/db][?query][#fragment]`
 * by an allow-list: every part must match its pattern, or the URL is
 * unparseable. The `@` that ends the userinfo must come before the first
 * `/`, `?` or `#`, and no other `@` may appear anywhere, so a password
 * holding a raw delimiter can never be read as a host, path or query.
 */
function parseUrl(url: string): ParsedUrl {
  const m = SCHEME.exec(url);
  if (!m) throw new UnparseableUrl();
  const after = url.slice(m[0].length);
  const at = after.indexOf("@");
  if (at >= 0 && (after.indexOf("@", at + 1) >= 0 || /[/?#]/.test(after.slice(0, at))))
    throw new UnparseableUrl();
  const userinfo = at < 0 ? undefined : after.slice(0, at);
  const rest = at < 0 ? after : after.slice(at + 1);
  const hashAt = rest.indexOf("#");
  const fragment = hashAt < 0 ? undefined : rest.slice(hashAt + 1);
  const beforeHash = hashAt < 0 ? rest : rest.slice(0, hashAt);
  const qAt = beforeHash.indexOf("?");
  const queryText = qAt < 0 ? undefined : beforeHash.slice(qAt + 1);
  const beforeQuery = qAt < 0 ? beforeHash : beforeHash.slice(0, qAt);
  const slash = beforeQuery.indexOf("/");
  const hosts = slash < 0 ? beforeQuery : beforeQuery.slice(0, slash);
  const db = slash < 0 ? undefined : beforeQuery.slice(slash + 1);
  for (const host of hosts.split(",")) {
    if (IPV6.test(host)) throw new Ipv6Host();
    if (!HOST_PORT.test(host)) throw new UnparseableUrl();
  }
  if (db !== undefined && !DB_NAME.test(db)) throw new UnparseableUrl();
  const query = queryText?.split("&").map((pair) => {
    const eq = pair.indexOf("=");
    const key = eq < 0 ? pair : pair.slice(0, eq);
    if (!QUERY_KEY.test(key)) throw new UnparseableUrl();
    return { key, value: eq < 0 ? "" : pair.slice(eq + 1) };
  });
  return { scheme: m[0], userinfo, hosts, db, query, fragment };
}

const shown = (key: string) => SHOWN_PARAMS.has(key.toLowerCase());

/** The label of a URL that did not parse: the scheme and nothing else. */
const hiddenLabel = (url: string) => `${SCHEME.exec(url)?.[0] ?? ""}<hidden: unparseable>`;

/**
 * A URL as the CLI prints it, built only from the parts parseUrl accepted:
 * scheme, hosts and ports, database name, and the values of the shown query
 * keys. The userinfo, every other query value and the fragment print as
 * `***`; a URL that does not parse prints as `<scheme>://<hidden: unparseable>`.
 */
export function redactUrl(url: string): string {
  let p: ParsedUrl;
  try {
    p = parseUrl(url);
  } catch {
    return hiddenLabel(url);
  }
  const query =
    p.query === undefined
      ? ""
      : `?${p.query.map((q) => `${q.key}=${shown(q.key) ? q.value : "***"}`).join("&")}`;
  return `${p.scheme}${p.userinfo === undefined ? "" : "***@"}${p.hosts}${
    p.db === undefined ? "" : `/${p.db}`
  }${query}${p.fragment === undefined ? "" : "#***"}`;
}

/**
 * The strings to scrub from error text: the password, masked query values
 * and the fragment, each raw, decoded and percent-encoded; for a URL that
 * does not parse, everything after the scheme.
 */
function urlSecrets(url: string): string[] {
  let found: string[];
  try {
    const p = parseUrl(url);
    found = [];
    if (p.userinfo?.includes(":")) found.push(p.userinfo.slice(p.userinfo.indexOf(":") + 1));
    for (const q of p.query ?? []) if (!shown(q.key)) found.push(q.value);
    if (p.fragment !== undefined) found.push(p.fragment);
  } catch {
    found = [url.slice(SCHEME.exec(url)?.[0].length ?? 0)];
  }
  const all = new Set(found.flatMap((s) => [s, safeDecode(s), encodeURIComponent(safeDecode(s))]));
  return [...all].filter((s) => s !== "").sort((a, b) => b.length - a.length);
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `text` with the URL, wherever it appears, replaced by its label, and every
 * secret it holds by `***`: anywhere when the secret has at least
 * SHORT_SECRET characters, otherwise only as a whole token, so a one-letter
 * password cannot turn "connect" into "conn***ct".
 */
export function redactSecrets(text: string, url: string): string {
  let out = text.split(url).join(redactUrl(url));
  for (const secret of urlSecrets(url)) {
    if (secret.length >= SHORT_SECRET) out = out.split(secret).join("***");
    else
      out = out.replace(
        new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(secret)}(?![\\p{L}\\p{N}])`, "gu"),
        "***",
      );
  }
  return out;
}

/**
 * Throws unless postgres.js can parse `url`: the same steps as its parseUrl
 * (the first host of a host list, then WHATWG URL, then decodeURIComponent of
 * the user and the password), so a URL it would choke on is refused here,
 * at once, as usage.
 */
function checkPostgresUrl(url: string): void {
  let host = url.slice(url.indexOf("://") + 3).split(/[?/]/)[0] ?? "";
  host = decodeURIComponent(host.slice(host.indexOf("@") + 1));
  const u = new URL(url.replace(host, host.split(",")[0] ?? ""));
  decodeURIComponent(u.username);
  decodeURIComponent(u.password);
}

/**
 * The log a command uses: `--db`, else `ENGRAM_DB_URL`, else the per-user
 * default. Either names `:memory:`, a SQLite file path (resolved against
 * `cwd`) or a `postgres://` URL. Any other `scheme://`, and a Postgres URL
 * postgres.js cannot parse, is a UsageError that prints no secret.
 */
export function dbTarget(
  spec: string | undefined,
  where: { cwd: string; home: string; env: Readonly<Record<string, string | undefined>> },
): DbTarget {
  const fromEnv = where.env[DB_URL_ENV] || undefined;
  const given = spec ?? fromEnv;
  const source = spec !== undefined ? "flag" : fromEnv !== undefined ? "env" : "default";
  const named = source === "env" ? DB_URL_ENV : "--db";
  const scheme = given === undefined ? undefined : SCHEME.exec(given)?.[1];
  if (given !== undefined && scheme !== undefined) {
    if (!POSTGRES_SCHEMES.has(scheme.toLowerCase()))
      throw new UsageError(
        `${named}: the ${scheme}:// scheme is not supported; give a SQLite path, :memory: or a postgres:// URL`,
      );
    const label = redactUrl(given);
    try {
      parseUrl(given);
      checkPostgresUrl(given);
    } catch (e) {
      if (e instanceof Ipv6Host)
        throw new UsageError(
          `${named}: a bracketed IPv6 host is not supported by the Postgres driver; use a hostname or an IPv4 address`,
        );
      throw new UsageError(`${named} is not a valid Postgres URL: ${hiddenLabel(given)}`);
    }
    return { backend: "postgres", url: given, label, source };
  }
  const path =
    given === MEMORY_DB
      ? MEMORY_DB
      : given === undefined
        ? defaultDb(where.home)
        : resolve(where.cwd, given);
  return { backend: "sqlite", path, label: path, source };
}
