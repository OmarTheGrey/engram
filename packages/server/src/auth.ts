// Verified actors (card E8.12, ADR 0042): how a served HTTP surface turns a
// bearer credential into the actor the operator configured for it.
//
//   - A JWT access token from the one configured issuer, verified with jose
//     against the issuer's keys: an asymmetric signature, `iss`, an `aud`
//     holding this server's audience, `exp` and `nbf` at the server's own
//     clock, and `sub`. The subjects file maps the exact (iss, sub) to an
//     actor; an unmapped subject is refused however valid (decision 2).
//   - A local API key (keys.ts), whose key-file entry carries its actor.
//
// No claim but iss, sub, aud, exp, nbf and iat decides, so no claim sets a
// level, a membership, a grant or a source (decision 3). One more is read
// and only recorded (card TW34, ADR 0042's amendment of 2026-12-06): `act`
// (RFC 8693 section 4.1), the agent the issuer says acts for the subject,
// its identity claims kept as canonical JSON beside each event the request
// appends; a malformed or oversized one is recorded as absent and the token
// still authenticates. The request's
// actor must name the credential's id and level and may only narrow its
// memberships; the source it sends is ignored and the credential's used
// (decision 4), except that a key marked for delegation is an agent's, so
// every act of it but a governance act is the model's (card TW38, core's
// actingSource). The
// binding is identity, not policy: the Plane still makes every decision with
// the actor it is given (AGENTS.md rule 1).
import { readFileSync } from "node:fs";
import { type Actor, type ActRole, actingSource, SoundId } from "@engram/core";
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  errors,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
  jwtVerify,
} from "jose";
import { z } from "zod";
import { DEFAULT_KEY_LIMITS, KeyLimits } from "./admission.ts";
import {
  fileStamp,
  HeldActor,
  KEY_PREFIX,
  type KeyStore,
  loadStamped,
  openKeyStore,
} from "./keys.ts";
import { UsageError } from "./workspace.ts";

/** Asymmetric signatures only: never `none`, never a secret shared with the issuer. */
export const JWT_ALGORITHMS = [
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
  "EdDSA",
  "Ed25519",
];

/** The clock skew allowed on exp and nbf, in seconds. */
export const CLOCK_TOLERANCE_S = 30;

// A subject and its issuer are recorded beside each event and tell one
// session's principal from another's, so they are ids too (card GV72).
export const SubjectEntry = z.strictObject({
  issuer: SoundId,
  subject: SoundId,
  actor: HeldActor,
});
export const SubjectsFile = z.strictObject({
  version: z.literal(1),
  subjects: z.array(SubjectEntry),
});

/** A token issuer and how its subjects map to actors. */
export interface JwtSetup {
  issuer: string;
  /** The audience a token must carry; the server's resource URL when unset. */
  audience?: string;
  keys: JWTVerifyGetKey;
  /** Each subject of the issuer the operator mapped, and the actor it acts as. */
  subjects: ReadonlyMap<string, HeldActor>;
  /**
   * Card GV32b: rereads the subjects file when its size or modification time
   * changed, replacing `subjects` in place, and tells each listener; a file
   * that no longer loads empties `subjects` (every token refused until it is
   * mended) and throws its usage error. Returns whether it reread. Absent on a
   * setup a caller built by hand.
   */
  reload?: () => boolean;
  /** Registers what runs after a reread (card GV32b). */
  onReload?: (fn: () => void) => void;
}

/** The credentials a served surface accepts; at least one is set. */
export interface Credentials {
  keys?: KeyStore;
  jwt?: JwtSetup;
  /** Card GV22: the wrong-key limits the key store runs under, for their count of refusals. */
  limits?: KeyLimits;
  /**
   * Card GV22: the TLS proxy in front (`--trusted-proxy`), whose own hop of
   * X-Forwarded-For names the client a wrong key is counted against.
   */
  trustedProxy?: string;
}

/** Who a request was authenticated as. */
export interface Principal {
  method: "jwt" | "api_key";
  /** The actor the operator configured for the credential. */
  actor: HeldActor;
  /** The token's issuer; null for an API key. */
  issuer: string | null;
  /** The token's subject, or the API key's id. */
  subject: string;
  /** A key marked for delegated governance acts (`engram key create --delegate`, card E8.18). */
  delegated?: true;
  /**
   * The plan an agent made this API key on for its person (card TW62's
   * review, finding 1): every act made with it is the agent's, attested
   * delegated and named with this plan.
   */
  minted?: string;
  /** The token's `act` claim as canonical JSON (card TW34); recorded, never decides. */
  act?: string;
}

/** The most bytes of an `act` claim's canonical JSON recorded; a longer one is recorded as absent. */
export const ACT_MAX_BYTES = 1024;
/** The most actors an `act` claim's chain records (each nested `act` an earlier one); a longer chain is recorded as absent. */
export const ACT_MAX_DEPTH = 8;

const plainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A claim value recorded: a non-empty string with no control character (C0,
 * DEL or C1), no format character (\p{Cf}: bidi overrides and isolates,
 * zero-width characters, the soft hyphen, the byte order mark) and no line
 * or paragraph separator, so a recorded name cannot move the terminal's
 * cursor, reorder what is drawn around it, or read as another name. A
 * homoglyph of another script is still a name (fix pass of PR #298;
 * packages/view/src/view.ts actChain checks the same on what it reads back).
 */
const identifier = (v: unknown): v is string =>
  typeof v === "string" && v !== "" && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v);

/**
 * One level of an `act` claim as recorded: its identity claims only, `iss`
 * and `sub` (RFC 8693 section 4.1: other claims inside `act` are not
 * meaningful for access), and its nested `act`, keys in sorted order; or
 * undefined when the level names no identity, holds a malformed identity,
 * or the chain is deeper than ACT_MAX_DEPTH.
 */
function actLevel(value: unknown, depth: number): string | undefined {
  if (!plainObject(value) || depth >= ACT_MAX_DEPTH) return undefined;
  const parts: string[] = [];
  if (value.act !== undefined) {
    const earlier = actLevel(value.act, depth + 1);
    if (earlier === undefined) return undefined;
    parts.push(`"act":${earlier}`);
  }
  for (const key of ["iss", "sub"] as const) {
    if (value[key] === undefined) continue;
    if (!identifier(value[key])) return undefined;
    parts.push(`"${key}":${JSON.stringify(value[key])}`);
  }
  if (value.iss === undefined && value.sub === undefined) return undefined;
  return `{${parts.join(",")}}`;
}

/**
 * A verified token's `act` claim as it is recorded (card TW34): each level's
 * `iss` and `sub` and its nested `act`, as canonical JSON (keys sorted),
 * every other claim dropped; at most ACT_MAX_DEPTH actors and ACT_MAX_BYTES
 * long. Undefined for anything else (not an object, a level naming no
 * identity, an identity that is not a plain string, a longer chain or
 * claim), so a malformed claim is recorded as absent. It names an agent the
 * issuer asserts; Engram verified the token, never the agent.
 */
export function actClaim(value: unknown): string | undefined {
  const text = actLevel(value, 0);
  if (text === undefined || Buffer.byteLength(text, "utf8") > ACT_MAX_BYTES) return undefined;
  return text;
}

export type AuthOutcome =
  | { ok: true; principal: Principal }
  | { ok: false; status: 401 | 403; invalidToken: boolean; message: string }
  // Card GV22: past a wrong-key limit, refused before any hash ran.
  | { ok: false; status: 429; invalidToken: false; message: string; retry_after_ms: number };

const unauthorized = (message: string, invalidToken: boolean): AuthOutcome => ({
  ok: false,
  status: 401,
  invalidToken,
  message,
});

/** The subjects file at `path`, for `issuer`: each subject once, each actor id once. */
export function loadSubjects(path: string, issuer: string): Map<string, HeldActor> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new UsageError(`--subjects ${path}: not a readable JSON file (${(e as Error).message})`);
  }
  const parsed = SubjectsFile.safeParse(raw);
  if (!parsed.success)
    throw new UsageError(
      `--subjects ${path}: not a subjects file: ${parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`).join("; ")}`,
    );
  const subjects = new Map<string, HeldActor>();
  const ids = new Set<string>();
  for (const entry of parsed.data.subjects) {
    if (entry.issuer !== issuer)
      throw new UsageError(
        `--subjects ${path}: subject ${entry.subject} names issuer ${entry.issuer}, not --issuer ${issuer}`,
      );
    if (subjects.has(entry.subject))
      throw new UsageError(`--subjects ${path}: subject ${entry.subject} appears twice`);
    if (ids.has(entry.actor.id))
      throw new UsageError(
        `--subjects ${path}: actor ${entry.actor.id} is mapped from two subjects; one actor is one subject`,
      );
    subjects.set(entry.subject, entry.actor);
    ids.add(entry.actor.id);
  }
  return subjects;
}

const LOOPBACK_URL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The issuer's keys: a JWKS URL (https, or http on loopback), fetched and
 * cached by jose when a token needs them, or a local JWKS file read now.
 */
export function openJwks(spec: string, resolvePath: (p: string) => string): JWTVerifyGetKey {
  if (/^https?:\/\//i.test(spec)) {
    const url = new URL(spec);
    if (url.protocol !== "https:" && !LOOPBACK_URL_HOSTS.has(url.hostname.toLowerCase()))
      throw new UsageError(`--jwks ${spec}: an issuer's keys are fetched over https only`);
    return createRemoteJWKSet(url);
  }
  const path = resolvePath(spec);
  let jwks: JSONWebKeySet;
  try {
    jwks = JSON.parse(readFileSync(path, "utf8")) as JSONWebKeySet;
    return createLocalJWKSet(jwks);
  } catch (e) {
    throw new UsageError(`--jwks ${spec}: not a JWKS file (${(e as Error).message})`);
  }
}

/** The credential flags `engram serve`, `engram mcp --http` and `engram doctor` take. */
export interface CredentialFlags {
  keys?: string;
  issuer?: string;
  jwks?: string;
  subjects?: string;
  audience?: string;
  /** Card GV22: the address the TLS proxy in front connects from; with keys only. */
  trustedProxy?: string;
}

/** Whether any credential flag is given. */
export const hasCredentialFlags = (flags: CredentialFlags) =>
  flags.keys !== undefined || flags.issuer !== undefined;

/**
 * The credentials the flags name, opened now, so a bad file is reported at
 * start; undefined when none is given. `--issuer` needs `--jwks` and
 * `--subjects`; those and `--audience` mean nothing without it.
 */
export function openCredentials(
  flags: CredentialFlags,
  resolvePath: (p: string) => string,
  /** Card GV22: the wrong-key limits' clock; performance.now unless a test moves its own. */
  clock: () => number = () => performance.now(),
): Credentials | undefined {
  if (flags.issuer === undefined) {
    const stray = (["jwks", "subjects", "audience"] as const).filter((f) => flags[f] !== undefined);
    if (stray.length > 0)
      throw new UsageError(`${stray.map((f) => `--${f}`).join(", ")} need --issuer`);
  }
  if (!hasCredentialFlags(flags)) return undefined;
  const credentials: Credentials = {};
  if (flags.keys !== undefined) {
    try {
      const limits = new KeyLimits(DEFAULT_KEY_LIMITS, clock);
      credentials.keys = openKeyStore(resolvePath(flags.keys), { limits });
      credentials.limits = limits;
      if (flags.trustedProxy !== undefined) credentials.trustedProxy = flags.trustedProxy;
    } catch (e) {
      throw new UsageError(`--keys: ${(e as Error).message}`);
    }
  }
  if (flags.issuer !== undefined) {
    if (flags.jwks === undefined || flags.subjects === undefined)
      throw new UsageError(
        "--issuer needs --jwks (the issuer's keys) and --subjects (who its subjects act as)",
      );
    const path = resolvePath(flags.subjects);
    const issuer = flags.issuer;
    const loaded = loadStamped(path, (p) => loadSubjects(p, issuer));
    const subjects = loaded.value;
    let seen = loaded.stamp;
    let failed: unknown;
    const listeners: (() => void)[] = [];
    credentials.jwt = {
      issuer,
      ...(flags.audience === undefined ? {} : { audience: flags.audience }),
      keys: openJwks(flags.jwks, resolvePath),
      subjects,
      // Card GV32b: reread when the file changed, as the key file is.
      // A file that failed to load keeps failing every reread until it
      // changes, so the membership watch never takes the emptied map for a
      // file that configures no one.
      reload: () => {
        const now = fileStamp(path);
        if (now === seen) {
          if (failed !== undefined) throw failed;
          return false;
        }
        seen = now;
        try {
          const next = loadSubjects(path, issuer);
          subjects.clear();
          for (const [k, v] of next) subjects.set(k, v);
          failed = undefined;
        } catch (e) {
          subjects.clear();
          failed = e;
          throw e;
        }
        for (const fn of listeners) {
          try {
            fn();
          } catch {
            // a listener's failure is its own
          }
        }
        return true;
      },
      onReload: (fn) => {
        listeners.push(fn);
      },
    };
  }
  return credentials;
}

/** Why jose refused a token, in words that name no key material. */
function tokenRefusal(e: unknown): string {
  if (e instanceof errors.JWTExpired) return "the token has expired";
  if (e instanceof errors.JWTClaimValidationFailed)
    return `the token's ${e.claim} claim does not hold for this server`;
  if (e instanceof errors.JOSEAlgNotAllowed) return "the token's signing algorithm is not accepted";
  if (e instanceof errors.JWKSNoMatchingKey) return "no key of the issuer verifies the token";
  return "the token is not a valid signed JWT of the issuer";
}

/**
 * Authenticates an Authorization header: a bearer API key or JWT. `audience`
 * is the server's own when the setup names none; `now` is the server's clock.
 */
export async function authenticate(
  credentials: Credentials,
  header: string | undefined,
  context: {
    now: string;
    audience: string;
    /** Card GV22: the client a wrong key is counted against (admission.ts clientOf); undefined for none. */
    from?: string | undefined;
  },
): Promise<AuthOutcome> {
  if (header === undefined || header.trim() === "")
    return unauthorized("this server needs a bearer credential (ADR 0042)", false);
  const m = /^Bearer[ ]+([^ ]+)[ ]*$/i.exec(header);
  if (m === null) return unauthorized("the Authorization header must be Bearer <credential>", true);
  const credential = m[1] ?? "";
  if (credential.startsWith(KEY_PREFIX)) {
    if (credentials.keys === undefined)
      return unauthorized("this server accepts no API keys", true);
    const check = await credentials.keys.verify(credential, context.now, context.from);
    if (!check.ok)
      return check.limited === undefined
        ? unauthorized(check.reason, true)
        : { ok: false, status: 429, invalidToken: false, message: check.reason, ...check.limited };
    return {
      ok: true,
      principal: {
        method: "api_key",
        actor: check.record.actor,
        issuer: null,
        subject: check.record.id,
        ...(check.record.delegate === true ? { delegated: true as const } : {}),
        ...(check.record.minted === undefined ? {} : { minted: check.record.minted }),
      },
    };
  }
  const jwt = credentials.jwt;
  if (jwt === undefined) return unauthorized("this server accepts no tokens", true);
  // Card GV32b: the subjects file as it stands; one that no longer loads maps no subject.
  try {
    jwt.reload?.();
  } catch {
    // emptied: the subject is refused below
  }
  let sub: unknown;
  let act: string | undefined;
  try {
    const { payload } = await jwtVerify(credential, jwt.keys, {
      issuer: jwt.issuer,
      audience: jwt.audience ?? context.audience,
      algorithms: JWT_ALGORITHMS,
      currentDate: new Date(context.now),
      clockTolerance: CLOCK_TOLERANCE_S,
      requiredClaims: ["exp", "sub"],
    });
    sub = payload.sub;
    act = actClaim(payload.act);
  } catch (e) {
    return unauthorized(tokenRefusal(e), true);
  }
  if (typeof sub !== "string" || sub === "") return unauthorized("the token has no subject", true);
  const actor = jwt.subjects.get(sub);
  if (actor === undefined)
    return {
      ok: false,
      status: 403,
      invalidToken: false,
      message: `no actor is configured for subject ${sub} of ${jwt.issuer}`,
    };
  return {
    ok: true,
    principal: {
      method: "jwt",
      actor,
      issuer: jwt.issuer,
      subject: sub,
      ...(act === undefined ? {} : { act }),
    },
  };
}

/**
 * The actor an authenticated request acts as (ADR 0042 decisions 3 and 4):
 * the credential's id, level and source, with the memberships the request
 * names when they are a subset of the credential's. Another id, another
 * level or a membership the credential does not hold is refused. `act`
 * names the credential's delegation mark and the route's side of ADR 0060's
 * division, always given (no default): a delegate key's act carries source
 * model unless it is a governance act (card TW38, failing closed).
 */
export function bindActor(
  held: HeldActor,
  claimed: Actor,
  act: { delegate: boolean; acts: ActRole },
): { ok: true; actor: Actor } | { ok: false; message: string } {
  if (claimed.id !== held.id)
    return {
      ok: false,
      message: `the request acts as ${claimed.id}, but its credential is ${held.id}'s`,
    };
  if (claimed.level !== held.level)
    return {
      ok: false,
      message: `the request reads as ${claimed.level}, but ${held.id}'s credential reads as ${held.level}`,
    };
  const extra = claimed.memberships.filter((m) => !held.memberships.includes(m));
  if (extra.length > 0)
    return {
      ok: false,
      message: `${held.id}'s credential does not hold membership of ${extra.join(", ")}`,
    };
  return {
    ok: true,
    actor: {
      id: held.id,
      level: held.level,
      memberships: claimed.memberships,
      source: actingSource(held.source, act.delegate, act.acts),
    },
  };
}

/**
 * Where a server resolves the actor ids of a guard's audience (card GV34):
 * the credentials it holds and nothing else, so no caller can describe an
 * audience member's memberships or level. Card GV33's directory (a members
 * file beside the keys and subjects files) adds itself here.
 */
export interface AudienceDirectory {
  /**
   * The actors `ids` act as at `now`, in any order, a repeat allowed; none
   * for an id the server holds no credential for. Asked once for a whole
   * audience, so every id is answered from one version of what is held.
   */
  actorsOf(ids: ReadonlySet<string>, now: string): readonly HeldActor[];
}

/**
 * The audience directory of the credentials a server holds (card GV34): the
 * actors of the key file's active keys and of the subjects file's mapped
 * subjects. An id several of them name with different memberships or levels
 * resolves to every one, so each must be able to read an item for it to be
 * admitted: the audience only narrows. Both files are read as they stand now:
 * the key store rereads its own, and the subjects file, which only a token or
 * the membership watch rereads otherwise (card GV32b), is reread here. A file
 * that does not load throws, and the guard fails whole: `authenticate` can
 * take the emptied map, since an unknown subject is refused, but here a
 * subject missing from it would leave an id that a key also holds with the
 * key's actor alone, which may read more.
 */
export function audienceDirectory(credentials: Credentials): AudienceDirectory {
  return {
    actorsOf(ids, now) {
      credentials.jwt?.reload?.();
      const out = [...(credentials.keys?.actors(ids, now) ?? [])];
      for (const actor of credentials.jwt?.subjects.values() ?? [])
        if (ids.has(actor.id)) out.push(actor);
      return out;
    },
  };
}

/**
 * The one refusal of an audience a server cannot resolve (card GV34): the
 * same words whichever id it was and whatever the server holds, so the
 * answer never says which id failed. It does say that the named audience
 * did not resolve as a whole, which an asker naming one id at a time can
 * use to learn who the server holds a credential for: stated, not closed
 * (the decision entry of card GV34); the gateway and the Slack door (cards
 * GV36 and GV41) fill the audience from a channel's members instead.
 */
export const UNRESOLVED_AUDIENCE =
  "the audience names an actor this server holds no credential for, so the guard is refused whole and nothing was decided; a server resolves an audience only from its key file and subjects file (--keys, --subjects of engram serve and engram mcp --http, or --audience-keys under --insecure-loopback, over stdio and in process)";

/**
 * The actors an audience given by `ids` resolves to (card GV34), or
 * undefined when any id resolves to none (the caller refuses the whole
 * guard with UNRESOLVED_AUDIENCE), in the order the ids were given, each
 * distinct actor once. An id equal to `asker` is the asker, already a
 * recipient, and resolves to nothing without refusing. Without a directory
 * every other id fails. One pass over what the directory holds, whichever id
 * fails, made before Plane.guard starts, as authenticating the request is: a
 * guard's deadline_ms does not cover it.
 */
export function resolveAudience(
  directory: AudienceDirectory | undefined,
  ids: readonly string[],
  asker: string,
  now: string,
): Actor[] | undefined {
  const wanted = new Set(ids);
  wanted.delete(asker);
  if (wanted.size === 0) return [];
  const held = new Map<string, Map<string, Actor>>([...wanted].map((id) => [id, new Map()]));
  for (const a of directory?.actorsOf(wanted, now) ?? []) {
    const key = JSON.stringify([a.level, [...a.memberships].sort()]);
    const of = held.get(a.id);
    if (of !== undefined && !of.has(key))
      of.set(key, { id: a.id, level: a.level, memberships: [...a.memberships] });
  }
  const each = [...held.values()];
  return each.some((of) => of.size === 0) ? undefined : each.flatMap((of) => [...of.values()]);
}

/** The well-known path of a resource's protected-resource metadata (RFC 9728 section 3.1). */
export function metadataPath(resource: string): string {
  const { pathname } = new URL(resource);
  return `/.well-known/oauth-protected-resource${pathname === "/" ? "" : pathname.replace(/\/$/, "")}`;
}

/** The metadata document (RFC 9728 section 2). */
export function protectedResourceMetadata(resource: string, credentials: Credentials) {
  return {
    resource,
    ...(credentials.jwt ? { authorization_servers: [credentials.jwt.issuer] } : {}),
    bearer_methods_supported: ["header"],
    resource_name: "Engram",
  };
}

/** The WWW-Authenticate value of a 401 (RFC 6750 section 3, RFC 9728 section 5.1). */
export function wwwAuthenticate(resource: string, invalidToken: boolean): string {
  const url = `${new URL(resource).origin}${metadataPath(resource)}`;
  return `Bearer resource_metadata="${url}"${invalidToken ? ', error="invalid_token"' : ""}`;
}
