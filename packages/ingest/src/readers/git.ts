// A git repository's history as evidence of expertise (card TW23, ADR 0063
// decision 4, the `tool` row of its table). Read through the `git` binary
// that `engram doctor` already requires for the Letta adapter, spawned with
// no shell and its arguments as a list: one `git log` over every commit
// reachable from HEAD, merges left out, each commit's id, author address,
// author date, message and the names of the files it changed. Never a diff,
// a blob or a file's content: `--name-only` lists paths and nothing else, so
// no file content reaches a record, the plan, the log or the cache.
//
// Each commit is one record, its author the address git names (lower case),
// so core's `authorship` decides whose it is against the person's addresses:
// a commit the person only co-authored is the author's, not the person's. An
// address is the person's by the configuration's say alone, since git lets
// anyone write any address (the card's risk). The records' source hash is
// the sha256 of the history as read (HEAD's id), and each locator is the
// commit's id. The person's own commits are also counted per path and period
// by core's `commitCounts`, and each count becomes one `tool` row in core's
// wording (`commitStatement`), so the row is reproducible from the records.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename, resolve } from "node:path";
import {
  authorship,
  type CommitTouch,
  commitCounts,
  commitStatement,
  dedupKey,
  type ImportSource,
  ingestRef,
  type OwnerIdentity,
  type PathPeriodCount,
  screenStaged,
} from "@engram/core";
import {
  type IngestRecord,
  PERSON,
  type ReadResult,
  type SourceMeta,
  UnknownFormatError,
} from "../reader.ts";
import type { PlannedRecord } from "../stage.ts";

/**
 * Between a commit's fields: NUL, the one byte git keeps out of every
 * message, address and path (review finding 2), so no commit can shift a field.
 */
const FIELD = "\u0000";
const HASH = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
/**
 * Configuration a repository's own config could set to make git run a
 * program while reading the history (review finding 1): an fsmonitor hook,
 * and a signature verifier shown beside each commit; both turned off.
 */
const SAFE = [
  "-c",
  "core.quotepath=off",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "log.showSignature=false",
  "-c",
  "gpg.program=false",
  "-c",
  "gpg.ssh.program=false",
  "-c",
  "gpg.x509.program=false",
];

/** What the history read holds: the records, every commit's touches by author, and the source as read. */
export interface GitRead {
  /** The repository's root, as resolved. */
  repo: string;
  /** The repository's folder name, which the `tool` rows name. */
  name: string;
  result: ReadResult & { path: string };
  /** Each commit's id, author date, changed paths and author address. */
  touches: (CommitTouch & { email: string })[];
}

/** A failure to read a repository: not one, no git, or git refused; nothing read. */
export class GitSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitSourceError";
  }
}

/** `git` with `args` in `repo`, no shell; its output, or a GitSourceError naming the repository. */
function git(repo: string, args: readonly string[]): string {
  const run = spawnSync(
    "git",
    // Paths as written, and no program a repository's config could name.
    [...SAFE, "-C", repo, ...args],
    { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, windowsHide: true },
  );
  if (run.error !== undefined)
    throw new GitSourceError(`git could not be run for ${repo}: ${run.error.message}`);
  if (run.status !== 0)
    throw new GitSourceError(`${repo} is not a git repository git can read: ${run.stderr.trim()}`);
  return run.stdout;
}

/** Whether `path` is inside a git work tree git can read. */
export function isGitRepository(path: string): boolean {
  const run = spawnSync("git", [...SAFE, "-C", path, "rev-parse", "--is-inside-work-tree"], {
    encoding: "utf8",
    windowsHide: true,
  });
  return run.status === 0 && run.stdout.trim() === "true";
}

/** The `user.email` git uses in the repository (its own, else the user's), lower case, or undefined. */
export function repoEmail(repo: string): string | undefined {
  const run = spawnSync("git", [...SAFE, "-C", repo, "config", "user.email"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const email = run.status === 0 ? run.stdout.trim().toLowerCase() : "";
  return email === "" ? undefined : email;
}

/**
 * Every non-merge commit reachable from HEAD in `repo`: one `commit` record
 * each (its message, its author address), and each commit's changed paths.
 * A repository with no commit reads as empty; anything git refuses is a
 * GitSourceError, and a line git prints in another shape an UnknownFormatError.
 */
export function readGit(repo: string): GitRead {
  const root = git(resolve(repo), ["rev-parse", "--show-toplevel"]).trim();
  const head = spawnSync("git", [...SAFE, "-C", root, "rev-parse", "--verify", "-q", "HEAD"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const headId = head.status === 0 ? head.stdout.trim() : "";
  const sha256 = createHash("sha256").update(`git-head:${headId}`).digest("hex");
  const source: SourceMeta = { path: root, size: 0, mtime: null, sha256 };
  const empty = (): GitRead => ({
    repo: root,
    name: basename(root),
    result: { reader: "git", path: root, source, version: "git log", records: [], skipped: 0 },
    touches: [],
  });
  if (headId === "") return empty();
  const out = git(root, [
    "log",
    "--no-merges",
    "--no-color",
    "--no-renames",
    "--no-show-signature",
    "--name-only",
    // Each commit: id, address, date and message, each ended by NUL, then its
    // changed paths a line each; the next commit's id follows the last path.
    "--format=%H%x00%ae%x00%aI%x00%B%x00",
    "HEAD",
  ]);
  const read = empty();
  const unknown = () =>
    new UnknownFormatError(
      `git log printed a commit this reader does not know the shape of in ${root}; nothing read`,
    );
  const fields = out.split(FIELD);
  if ((fields.length - 1) % 4 !== 0) throw unknown();
  let hash = fields[0]?.trim() ?? "";
  for (let i = 1; i < fields.length; i += 4) {
    const [email, date, message, tail] = fields.slice(i, i + 4) as [string, string, string, string];
    if (!HASH.test(hash)) throw unknown();
    const lines = tail.split("\n");
    const last = i + 4 >= fields.length;
    const next = last ? "" : (lines.pop() ?? "").trim();
    if (!last && !HASH.test(next)) throw unknown();
    const names = lines.join("\n");
    const ts = new Date(date);
    if (Number.isNaN(ts.getTime()))
      throw new UnknownFormatError(`git log printed the date ${date} for ${hash}; nothing read`);
    const address = email.trim().toLowerCase();
    const record: IngestRecord = {
      source: "git",
      record_id: hash,
      // The person typed a commit's message; whose it is, core decides by the address.
      author: { ...PERSON(true), id: address },
      kind: "commit",
      ts: ts.toISOString(),
      text: message.trim(),
      sha256,
      locator: hash,
    };
    read.result.records.push(record);
    read.touches.push({
      hash,
      ts: record.ts as string,
      files: names
        .split("\n")
        .map((n) => n.trim())
        .filter((n) => n !== ""),
      email: address,
    });
    hash = next;
  }
  return read;
}

/**
 * The `tool` rows of a history: core's counts over the person's own commits
 * (an author address core finds the person's), written at or after `since`
 * when given, each stated in core's words as a semantic candidate whose
 * reference names the batch, `git`, the history's hash and `stats:<path>@<period>`.
 * The same history and addresses give the same rows, word for word.
 */
export function gitToolRows(
  read: GitRead,
  options: {
    identity: OwnerIdentity;
    batch: string;
    at: string;
    confidence: number;
    since?: string;
    /**
     * The counts staged before, by locator (`stats:<path>@<period>`): the
     * same words are not staged again, and new words name the item they
     * replace (review finding 3).
     */
    staged?: ReadonlyMap<string, { dedup: string; item_id: string }>;
  },
): {
  rows: PlannedRecord[];
  counts: PathPeriodCount[];
  skipped: { already_staged: number; screened: Record<string, number> };
} {
  const since = options.since === undefined ? undefined : Date.parse(options.since);
  const own = read.touches.filter(
    (t) =>
      authorship({ role: "person", id: t.email, typed: true }, options.identity) === "own" &&
      (since === undefined || Date.parse(t.ts) >= since),
  );
  const counts = commitCounts(own);
  const file = read.result.source as SourceMeta;
  const skipped = { already_staged: 0, screened: {} as Record<string, number> };
  const rows: PlannedRecord[] = [];
  for (const count of counts) {
    const text = commitStatement(count, read.name);
    const locator = `stats:${count.path}@${count.period}`;
    // A folder's name may hold an address or a secret: screened as a prompt is (finding 6).
    const screen = screenStaged(text);
    if (!screen.ok) {
      for (const k of screen.kinds) skipped.screened[k] = (skipped.screened[k] ?? 0) + 1;
      continue;
    }
    const before = options.staged?.get(locator);
    if (before?.dedup === dedupKey(text)) {
      skipped.already_staged++;
      continue;
    }
    const record: IngestRecord = {
      source: "git",
      record_id: locator,
      author: { role: "tool", id: null, typed: false },
      kind: "other",
      ts: null,
      text,
      sha256: file.sha256,
      locator,
    };
    const source: ImportSource = {
      class: "semantic",
      content: text,
      confidence: options.confidence,
      valid_from: options.at,
      valid_to: null,
      ttl: null,
      status: "candidate",
      provenance: { kind: "tool" },
      ref: ingestRef({ batch: options.batch, source: "git", sha256: file.sha256, locator }),
    };
    rows.push({
      record,
      file,
      source,
      ...(before === undefined
        ? {}
        : {
            note: `the count changed: replaces ${before.item_id}, which stays until retired`,
          }),
    });
  }
  return { rows, counts, skipped };
}
